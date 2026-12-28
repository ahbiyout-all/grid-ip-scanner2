import { RemoteActionType, RemoteActionResult } from '../types';
import { getApiUrl } from './apiConfig';
import { copyTextToClipboard } from './clipboard';
import { normalizeConnectPath } from './ipPortConnectUtils';

const isValidIPv4 = (ip: string): boolean => {
  const parts = ip.split('.');
  if (parts.length !== 4) return false;
  return parts.every((part) => {
    if (!/^\d{1,3}$/.test(part)) return false;
    const n = Number(part);
    return n >= 0 && n <= 255;
  });
};

export const executeRemoteAction = async (
  ip: string,
  action: RemoteActionType,
  port?: number,
  customPath?: string
): Promise<RemoteActionResult> => {
  const cleanIp = ip.trim();
  if (!isValidIPv4(cleanIp)) {
    return { success: false, action, message: '유효한 IPv4 주소가 아닙니다.' };
  }
  const validPort = typeof port === 'number' && Number.isInteger(port) && port >= 1 && port <= 65535 ? port : undefined;
  const safePath = normalizeConnectPath(customPath);

  // 1. Web browser actions
  if (action === 'web') {
    const webPort = validPort && validPort !== 80 ? `:${validPort}` : '';
    const targetUrl = `http://${cleanIp}${webPort}${safePath}`;
    try {
      const link = document.createElement('a');
      link.href = targetUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (_) {
      window.location.href = targetUrl;
    }
    return {
      success: true,
      action,
      message: `웹 관리자 페이지로 이동합니다: ${targetUrl}`,
      command: targetUrl
    };
  }

  if (action === 'web_ssl') {
    const webPort = validPort && validPort !== 443 ? `:${validPort}` : '';
    const targetUrl = `https://${cleanIp}${webPort}${safePath}`;
    try {
      const link = document.createElement('a');
      link.href = targetUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (_) {
      window.location.href = targetUrl;
    }
    return {
      success: true,
      action,
      message: `보안 웹(HTTPS) 페이지로 이동합니다: ${targetUrl}`,
      command: targetUrl
    };
  }

  // 2. System client actions via Go Backend / Native shell execution
  try {
    const res = await fetch(getApiUrl(`/api/remote-action?action=${action}&ip=${encodeURIComponent(cleanIp)}${validPort ? `&port=${validPort}` : ''}`), {
      method: 'POST'
    });
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (contentType.includes('application/json')) {
      const data = await res.json();
      if (res.ok && data && data.success) {
        return {
          success: true,
          action,
          message: data.message || `원격 실행 명령이 전달되었습니다: ${data.command || action}`,
          command: data.command
        };
      }
      if (data && data.success === false && res.status !== 501) {
        return {
          success: false,
          action,
          message: data.error || `원격 명령 실행에 실패했습니다: ${data.command || action}`,
          command: data.command
        };
      }
    }
  } catch (e) {
    // Backend API failed or running in pure web mode - perform protocol fallback
  }

  // 3. Browser-side protocol fallback
  switch (action) {
    case 'rdp': {
      // Generate a dynamic temporary .rdp file download for instant one-click connection
      const rdpContent = `full address:s:${cleanIp}${validPort ? `:${validPort}` : ''}\r\nprompt for credentials:i:1\r\nadministrative session:i:1\r\n`;
      const blob = new Blob([rdpContent], { type: 'application/x-rdp' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `connect_${cleanIp.replace(/\./g, '_')}.rdp`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);

      return {
        success: true,
        action,
        message: `원격 데스크톱(RDP) 연결 파일(.rdp)이 생성되었습니다 (mstsc /v:${cleanIp}).`,
        command: `mstsc.exe /v:${cleanIp}`
      };
    }

    case 'ssh': {
      const sshUrl = `ssh://root@${cleanIp}${validPort && validPort !== 22 ? `:${validPort}` : ''}`;
      try {
        const link = document.createElement('a');
        link.href = sshUrl;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      } catch (_) {
        window.location.href = sshUrl;
      }
      return {
        success: true,
        action,
        message: `기본 SSH 클라이언트(터미널/PuTTY)를 호출합니다: ${sshUrl}`,
        command: `ssh root@${cleanIp}${validPort && validPort !== 22 ? ` -p ${validPort}` : ''}`
      };
    }

    case 'smb': {
      const smbPath = `\\\\${cleanIp}`;
      const copied = await copyTextToClipboard(smbPath);
      return {
        success: true,
        action,
        message: copied
          ? `SMB 공유 폴더 경로 (${smbPath})가 클립보드에 복사되었습니다. 파일 탐색기 주소창에 붙여넣어 연결하세요.`
          : `SMB 공유 폴더 경로: ${smbPath} (파일 탐색기 주소창에 입력하세요).`,
        command: `explorer.exe ${smbPath}`
      };
    }

    case 'ping': {
      const pingCmd = `ping -t ${cleanIp}`;
      const copied = await copyTextToClipboard(pingCmd);
      return {
        success: true,
        action,
        message: copied
          ? `웹 미리보기 모드에서는 콘솔 창을 직접 열 수 없어 Ping 명령(${pingCmd})을 클립보드에 복사했습니다.`
          : `Ping 진단 명령: ${pingCmd}`,
        command: pingCmd
      };
    }

    case 'traceroute': {
      const traceCmd = `tracert -d ${cleanIp}`;
      const copied = await copyTextToClipboard(traceCmd);
      return {
        success: true,
        action,
        message: copied
          ? `웹 미리보기 모드에서는 콘솔 창을 직접 열 수 없어 경로 추적 명령(${traceCmd})을 클립보드에 복사했습니다.`
          : `경로 추적 명령: ${traceCmd}`,
        command: traceCmd
      };
    }

    default:
      return {
        success: false,
        action,
        message: '지원되지 않는 원격 동작입니다.'
      };
  }
};
