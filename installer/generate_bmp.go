package main

import (
	"bytes"
	"encoding/binary"
	"image"
	"image/color"
	"image/draw"
	_ "image/png"
	"math"
	"os"
)

func compositeOver(fg, bg color.RGBA) color.RGBA {
	// Standard Porter-Duff src-over in 0..255 sRGB
	a := float64(fg.A) / 255.0
	invA := 1.0 - a
	r := uint8(math.Round(float64(fg.R)*a + float64(bg.R)*invA))
	g := uint8(math.Round(float64(fg.G)*a + float64(bg.G)*invA))
	b := uint8(math.Round(float64(fg.B)*a + float64(bg.B)*invA))
	return color.RGBA{R: r, G: g, B: b, A: 255}
}

func writeBMP24(path string, img image.Image) error {
	bounds := img.Bounds()
	width := bounds.Dx()
	height := bounds.Dy()

	rowSize := (width*3 + 3) &^ 3
	pixelArraySize := rowSize * height
	fileSize := 54 + pixelArraySize

	buf := new(bytes.Buffer)

	// BMP Header (14 bytes)
	buf.WriteString("BM")
	binary.Write(buf, binary.LittleEndian, uint32(fileSize))
	binary.Write(buf, binary.LittleEndian, uint16(0))
	binary.Write(buf, binary.LittleEndian, uint16(0))
	binary.Write(buf, binary.LittleEndian, uint32(54)) // offset

	// DIB Header (BITMAPINFOHEADER - 40 bytes)
	binary.Write(buf, binary.LittleEndian, uint32(40))
	binary.Write(buf, binary.LittleEndian, int32(width))
	binary.Write(buf, binary.LittleEndian, int32(height)) // positive = bottom-up
	binary.Write(buf, binary.LittleEndian, uint16(1))     // planes
	binary.Write(buf, binary.LittleEndian, uint16(24))    // bits per pixel
	binary.Write(buf, binary.LittleEndian, uint32(0))     // BI_RGB (uncompressed)
	binary.Write(buf, binary.LittleEndian, uint32(pixelArraySize))
	binary.Write(buf, binary.LittleEndian, int32(2835))   // 72 DPI
	binary.Write(buf, binary.LittleEndian, int32(2835))
	binary.Write(buf, binary.LittleEndian, uint32(0))
	binary.Write(buf, binary.LittleEndian, uint32(0))

	whiteBg := color.RGBA{R: 255, G: 255, B: 255, A: 255}

	// Pixel data: bottom-to-top, BGR order
	pad := make([]byte, rowSize-width*3)
	for y := height - 1; y >= 0; y-- {
		for x := 0; x < width; x++ {
			nrgba := color.NRGBAModel.Convert(img.At(bounds.Min.X+x, bounds.Min.Y+y)).(color.NRGBA)
			c := compositeOver(color.RGBA{R: nrgba.R, G: nrgba.G, B: nrgba.B, A: nrgba.A}, whiteBg)
			buf.WriteByte(c.B)
			buf.WriteByte(c.G)
			buf.WriteByte(c.R)
		}
		buf.Write(pad)
	}

	return os.WriteFile(path, buf.Bytes(), 0644)
}

// resizeAreaAverage performs premultiplied-alpha box/area downsampling for crisp, anti-aliased icons.
func resizeAreaAverage(src image.Image, w, h int) *image.NRGBA {
	dst := image.NewNRGBA(image.Rect(0, 0, w, h))
	srcBounds := src.Bounds()
	sw := float64(srcBounds.Dx())
	sh := float64(srcBounds.Dy())

	for y := 0; y < h; y++ {
		sy0 := float64(y) * sh / float64(h)
		sy1 := float64(y+1) * sh / float64(h)
		yStart := int(math.Floor(sy0))
		yEnd := int(math.Ceil(sy1))

		for x := 0; x < w; x++ {
			sx0 := float64(x) * sw / float64(w)
			sx1 := float64(x+1) * sw / float64(w)
			xStart := int(math.Floor(sx0))
			xEnd := int(math.Ceil(sx1))

			var sumR, sumG, sumB, sumA, sumW float64
			for sy := yStart; sy < yEnd; sy++ {
				if sy < 0 || sy >= srcBounds.Dy() {
					continue
				}
				wy := math.Min(sy1, float64(sy+1)) - math.Max(sy0, float64(sy))
				if wy <= 0 {
					continue
				}
				for sx := xStart; sx < xEnd; sx++ {
					if sx < 0 || sx >= srcBounds.Dx() {
						continue
					}
					wx := math.Min(sx1, float64(sx+1)) - math.Max(sx0, float64(sx))
					if wx <= 0 {
						continue
					}
					weight := wx * wy
					n := color.NRGBAModel.Convert(src.At(srcBounds.Min.X+sx, srcBounds.Min.Y+sy)).(color.NRGBA)
					alpha := float64(n.A) / 255.0
					sumR += float64(n.R) * alpha * weight
					sumG += float64(n.G) * alpha * weight
					sumB += float64(n.B) * alpha * weight
					sumA += alpha * weight
					sumW += weight
				}
			}

			if sumW <= 0 || sumA <= 1e-6 {
				dst.SetNRGBA(x, y, color.NRGBA{0, 0, 0, 0})
				continue
			}
			avgA := sumA / sumW
			r := uint8(math.Min(255, math.Max(0, math.Round(sumR/sumA))))
			g := uint8(math.Min(255, math.Max(0, math.Round(sumG/sumA))))
			b := uint8(math.Min(255, math.Max(0, math.Round(sumB/sumA))))
			a := uint8(math.Min(255, math.Max(0, math.Round(avgA*255.0))))
			dst.SetNRGBA(x, y, color.NRGBA{R: r, G: g, B: b, A: a})
		}
	}
	return dst
}

func main() {
	pngPath := "icon.png"
	if _, err := os.Stat(pngPath); err != nil {
		pngPath = "../icon.png"
	}
	f, err := os.Open(pngPath)
	if err != nil {
		return
	}
	defer f.Close()

	src, _, err := image.Decode(f)
	if err != nil {
		return
	}

	// 1. Wizard Small Image (55x55) composited cleanly on white
	smallIcon := resizeAreaAverage(src, 49, 49)
	small := image.NewRGBA(image.Rect(0, 0, 55, 55))
	whiteBg := color.RGBA{R: 255, G: 255, B: 255, A: 255}
	draw.Draw(small, small.Bounds(), &image.Uniform{whiteBg}, image.Point{}, draw.Src)
	for y := 0; y < 49; y++ {
		for x := 0; x < 49; x++ {
			n := smallIcon.NRGBAAt(x, y)
			small.SetRGBA(x+3, y+3, compositeOver(color.RGBA{R: n.R, G: n.G, B: n.B, A: n.A}, whiteBg))
		}
	}
	_ = writeBMP24("installer/wizard_small.bmp", small)
	_ = writeBMP24("wizard_small.bmp", small)

	// 2. Wizard Large Image (164x314) with branded deep navy background
	large := image.NewRGBA(image.Rect(0, 0, 164, 314))
	navyBg := color.RGBA{R: 15, G: 23, B: 42, A: 255}
	draw.Draw(large, large.Bounds(), &image.Uniform{navyBg}, image.Point{}, draw.Src)
	iconResized := resizeAreaAverage(src, 128, 128)
	for y := 0; y < 128; y++ {
		for x := 0; x < 128; x++ {
			n := iconResized.NRGBAAt(x, y)
			large.SetRGBA(18+x, 50+y, compositeOver(color.RGBA{R: n.R, G: n.G, B: n.B, A: n.A}, navyBg))
		}
	}

	_ = writeBMP24("installer/wizard_large.bmp", large)
	_ = writeBMP24("wizard_large.bmp", large)
}
