
export type IPStatus = 'idle' | 'scanning' | 'active' | 'inactive' | 'error';

export interface SoftTrustInfo {
  isSoftTrusted: boolean;
  reason: string;
  similarityScore: number;
  matchedPreviousIp?: string;
  matchedPreviousMac?: string;
  matchedSignature?: string;
  graceExpiresAt?: number;
}

export type NameSourceType =
  | 'CUSTOM'
  | 'SMB'
  | 'NETBIOS'
  | 'MDNS'
  | 'WSD'
  | 'UPNP'
  | 'SNMP'
  | 'DNS'
  | 'WEB'
  | 'UNKNOWN';

export interface DeviceInfo {
  ip: string;
  mac?: string;
  vendor?: string;
  chipsetVendor?: string;
  realVendor?: string;
  vendorSource?: 'UPNP' | 'MDNS' | 'OUI' | 'HTTP' | 'SNMP' | string;
  realVendorConfidence?: number;
  chipsetConfidence?: number;
  confidenceScore?: number;
  priorityRank?: number;
  ouiBlockType?: 'MA-L' | 'MA-M' | 'MA-S' | 'LAA' | 'LAA-VM' | 'PRIVATE' | 'UNKNOWN' | string;
  ouiPrefix?: string;
  isRandomizedMac?: boolean;
  isChipsetOem?: boolean;
  deviceCategory?: string;
  classificationReasons?: { source: string; detail: string; weight: number }[];
  hostname?: string;
  nameSource?: NameSourceType;
  hostnameSources?: Record<string, string>;
  webTitle?: string;
  os?: string;
  latency?: number;
  openPorts?: number[];
  lastSeen?: string;
  mdns?: string;
  upnp?: string;
  snmp?: string;
  udp161Open?: boolean;
  snmpAuthStatus?: 'matched' | 'auth_required' | 'none' | string;
  snmpSysObjectId?: string;
  snmpSysDescr?: string;
  httpHeaders?: string;
  tlsCertInfo?: string;
  mdnsServices?: string[];
  wsdInfo?: string;
  upnpDeviceType?: string;
  smbOsInfo?: string;
  sshBanner?: string;
  lldpCapabilities?: string[];
  ttl?: number;
  customNickname?: string;
  notes?: string;
  isConflict?: boolean;
  conflictDetails?: string;
  isNewDevice?: boolean;
  softTrustInfo?: SoftTrustInfo;
  deviceType?: string;
  deviceModel?: string;
  switchIp?: string;
  switchName?: string;
  switchPort?: string;
  switchVlanId?: number;
  switchPortSpeedMbps?: number;
  isUplink?: boolean;
}

export interface ScanResult {
  ip: string;
  status: IPStatus;
  device?: DeviceInfo;
  missCount?: number;
  isConflict?: boolean;
  conflictDetails?: string;
  isNewDevice?: boolean;
  softTrustInfo?: SoftTrustInfo;
}

export interface DeviceAlias {
  mac: string;
  ip?: string;
  nickname: string;
  notes?: string;
  updatedAt: string;
}

export type RemoteActionType = 'web' | 'web_ssl' | 'rdp' | 'ssh' | 'smb' | 'ping' | 'traceroute';

export interface RemoteActionResult {
  success: boolean;
  action: RemoteActionType;
  message: string;
  command?: string;
}

export interface WoLResult {
  success: boolean;
  mac: string;
  ip?: string;
  packetsSent: number;
  message: string;
}

export interface InterfaceInfo {
  name: string;
  ip: string;
  ipv6?: string;
  subnet: string;
  cidr?: string;
  mac?: string;
  status: 'up' | 'down';
  type: 'physical' | 'virtual' | 'loopback' | 'vpn' | 'other';
  mtu?: number;
  flags?: string[];
  isDefault?: boolean;
  isSynthetic?: boolean;
}

export interface NetworkConfig {
  subnet: string;
  start: number;
  end: number;
  timeout: number;
  cidr?: string;
}

export type LicenseTier = 'free' | 'pro' | 'enterprise';

export interface LicenseFeatures {
  visualGrid: boolean;
  fastPing: boolean;
  ouiLookup: boolean;
  portScanDeep: boolean;
  diffCompare: boolean;
  autoMonitor: boolean;
  exportReport: boolean;
  multiSubnet: boolean;
  remoteBoot: boolean;
  intruderDetection: boolean;
  variableCidrPro?: boolean;
  variableCidrEnterprise?: boolean;
  deviceTimelinePro?: boolean;
  snmpL2Mapping?: boolean;
  batchOpsQueue?: boolean;
  maxCidrPrefix?: number;
  timelineRetentionDays?: number;
  snmpL2MaxSwitches?: number;
  batchQueueMaxTargets?: number;
}

export type LicenseType = 'lifetime' | 'annual' | 'trial' | 'free';

export type StorageMediaType = 'removable_usb' | 'fixed_disk' | 'network_share' | 'unknown';

export type StorageBindingStatus =
  | 'unlicensed'
  | 'verified_usb'
  | 'verified_fixed_pc'
  | 'clone_mismatch'
  | 'clock_tamper'
  | 'lease_expired'
  | 'duplicate_seat'
  | 'signature_invalid'
  | 'revoked';

export interface DuplicateSeatConflict {
  detected: boolean;
  conflictHost?: string;
  conflictIp?: string;
  detectedAt?: string;
  message?: string;
}

export interface StorageBindingSnapshot {
  mediaType: StorageMediaType;
  deviceLabel?: string;
  busType?: string;
  vendorId?: string;
  productId?: string;
  hasHardwareSerial: boolean;
  fingerprintHash?: string;
  fingerprintShort?: string;
  strictOnlineCapHours?: number;
}

export interface LicenseInfo {
  tier: LicenseTier;
  licenseType?: LicenseType;
  licensedTo?: string;
  licenseKey?: string;
  licenseId?: string;
  issuedAt?: string;
  expiresAt?: string;
  maxSubnets: number;
  features: LicenseFeatures;
  bindingStatus?: StorageBindingStatus;
  bindingReason?: string;
  boundMediaType?: StorageMediaType;
  boundDeviceLabel?: string;
  bindingHashShort?: string;
  hasHardwareSerial?: boolean;
  leaseIssuedAt?: string;
  leaseExpiresAt?: string;
  offlineGraceDaysLeft?: number;
  hybridMode?: 'online_verified' | 'offline_grace' | 'local_sealed' | 'unverified';
  signatureVerified?: boolean;
  duplicateConflict?: DuplicateSeatConflict;
  backendAuthoritative?: boolean;
  trialUsed?: boolean;
  trialActivatedAt?: string;
  lastError?: string;
  binding?: StorageBindingSnapshot;
}

export interface PortAuditItem {
  port: number;
  service: string;
  protocol: string;
  risk: 'safe' | 'low' | 'medium' | 'high';
  description: string;
  banner?: string;
}

export interface PortScanResult {
  ip: string;
  totalChecked: number;
  openPorts: PortAuditItem[];
  scanDurationMs: number;
}

export interface ScanSnapshot {
  id: string;
  timestamp: number;
  label: string;
  subnet: string;
  start: number;
  end: number;
  activeCount: number;
  results: Record<string, ScanResult>;
}

export type DiffStatus = 'new' | 'offline' | 'changed' | 'same';

export interface DiffItem {
  ip: string;
  diffStatus: DiffStatus;
  category?: 'security_alert' | 'hardware_change' | 'network_change' | 'connectivity' | 'identical';
  current?: ScanResult;
  previous?: ScanResult;
  changeDetails: string[];
  macChanged?: boolean;
  portsAdded?: number[];
  portsRemoved?: number[];
  latencyDiffMs?: number;
  hostnameChanged?: boolean;
  vendorChanged?: boolean;
  hasSecurityRisk?: boolean;
}

export interface DiffAnalysisResult {
  baselineName?: string;
  targetName?: string;
  diffMap: Record<string, DiffStatus>;
  items: DiffItem[];
  summary: {
    newCount: number;
    offlineCount: number;
    changedCount: number;
    sameCount: number;
    securityAlertCount?: number;
    totalEvaluated: number;
  };
}

export type ScheduleInterval = 
  | '15m' 
  | '30m' 
  | 'hourly' 
  | 'every_2h' 
  | 'every_6h' 
  | 'every_12h' 
  | 'daily' 
  | 'weekly' 
  | 'custom';

export interface ScheduledScanRunRecord {
  id: string;
  scheduleId: string;
  scheduleName: string;
  timestamp: number;
  subnet: string;
  activeCount: number;
  totalCount: number;
  durationMs: number;
  snapshotId?: string;
  autoReportIds?: string[];
  newDevicesCount?: number;
  offlineDevicesCount?: number;
  changedDevicesCount?: number;
  status: 'success' | 'failed' | 'aborted';
  errorMessage?: string;
}

export type AutoExportFormat = 'pdf' | 'xlsx' | 'excel' | 'csv' | 'json' | 'markdown' | 'html';

export interface ScanSchedule {
  id: string;
  name: string;
  enabled: boolean;
  subnet: string;
  start: number;
  end: number;
  scanMode: 'fast' | 'standard' | 'precision';
  deepScan: boolean;
  intervalType: ScheduleInterval;
  intervalMinutes: number;
  autoSaveSnapshot: boolean;
  snapshotPrefix?: string;
  notifyOnCompletion: boolean;
  notifyOnChangesOnly: boolean;
  autoExportEnabled?: boolean;
  autoExportFormats?: AutoExportFormat[];
  autoExportScope?: ReportScope;
  autoExportOnChangesOnly?: boolean;
  autoDownloadFile?: boolean;
  lastRun?: number;
  nextRun?: number;
  createdAt: number;
  updatedAt: number;
  totalRuns: number;
}

export type ReportScope = 'summary' | 'active' | 'search' | 'all' | 'audit' | 'diff';
export type ReportFormat = 'pdf' | 'xlsx' | 'excel' | 'csv' | 'html_grid' | 'html_audit' | 'json' | 'markdown';
export type ReportColumnKey =
  | 'ip'
  | 'status'
  | 'mac'
  | 'vendor'
  | 'chipsetVendor'
  | 'hostname'
  | 'nameSource'
  | 'latency'
  | 'openPorts'
  | 'deviceType'
  | 'os'
  | 'aliasNotes'
  | 'switchPort'
  | 'riskLevel';
export type ReportSortKey = 'ip' | 'status' | 'hostname' | 'latency' | 'ports' | 'risk';

export interface ReportBrandingConfig {
  reportTitle: string;
  reportSubtitle: string;
  organizationName: string;
  auditorName: string;
  classificationLabel: string;
  footerNote: string;
  logoDataUrl?: string;
  accentColor?: string;
}

export interface ReportConfig {
  scope: ReportScope;
  format: ReportFormat;
  sortBy: ReportSortKey;
  sortDir: 'asc' | 'desc';
  selectedColumns: ReportColumnKey[];
  baselineSnapshotId?: string | null;
  includeInactiveInExcel?: boolean;
  includeDiffSection?: boolean;
}

export interface AutoGeneratedReportRecord {
  id: string;
  scheduleId: string;
  scheduleName: string;
  runRecordId?: string;
  createdAt: number;
  subnet: string;
  format: AutoExportFormat;
  scope: ReportScope;
  filename: string;
  mimeType: string;
  activeCount: number;
  totalCount: number;
  newCount?: number;
  offlineCount?: number;
  changedCount?: number;
  contentText?: string;
  contentBase64?: string;
  summaryNote?: string;
}

export interface NativeModulesStatus {
  platform?: string;
  probeEngine: boolean;
  portIocp: boolean;
  discovery: boolean;
  ouiTrie: boolean;
  bannerGrabber: boolean;
  pcapAnalyzer: boolean;
  fingerprintEngine: boolean;
  topologyGuard: boolean;
  npcapLoaded: boolean;
  npcapInstalled?: boolean;
  npcapDriverVersion?: string;
  npcapInstallMode?: string;
  npcapDriverPath?: string;
  npcapServiceState?: string;
  isAdmin?: boolean;
  pktmonAvailable?: boolean;
  activeCaptureBackend?: string;
  l2CaptureReady?: boolean;
}

export interface NativeDiscoveryResult {
  hostname: string;
  modelName: string;
  manufacturer: string;
  workgroup: string;
  serviceType: string;
  protocolsDiscovered: number;
}

export interface NativeDeepBannerResult {
  serverHeader?: string;
  htmlTitle?: string;
  sshBanner?: string;
  rtspServer?: string;
  tlsSubject?: string;
  detectedProtocol: number;
}

export interface NativeOsDetectResult {
  ip: string;
  osName: string;
  ttl: number;
  supported: boolean;
}

export interface NativeArpSpoofResult {
  spoofingDetected: boolean;
  alert: string;
}

export interface NativeFingerprintResult {
  categoryCode: number;
  categoryName: string;
  detectedOS: string;
  hardwareModel: string;
  confidencePercent: number;
  riskLevel: 'CLEAN' | 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  riskScore: number;
  vulnerabilityCount: number;
  vulnerabilities: string;
  recommendation: string;
}

export interface NativeTopologyGuardAlert {
  ip: string;
  deltaStatus: number;
  anomalyMask: number;
  similarityScore: number;
  isSoftTrusted: boolean;
  matchedPrevIp: string;
  reason: string;
}

export interface NativeTopologyGuardResult {
  engine: string;
  version: number;
  totalEvaluated: number;
  newCount: number;
  offlineCount: number;
  changedCount: number;
  sameCount: number;
  conflictCount: number;
  multiIpMacCount: number;
  proxyArpInfoCount: number;
  laaRandomCount: number;
  virtualNicCount: number;
  hardIntruderCount: number;
  softTrustedCount: number;
  highRiskDeltaCount: number;
  elapsedMicroseconds: number;
  alerts: NativeTopologyGuardAlert[];
}

export interface IntruderLogRecord {
  id: string;
  timestamp: number;
  dateStr: string;
  ip: string;
  mac?: string;
  vendor?: string;
  hostname?: string;
  detectedBy: 'background_service' | 'tray_agent' | 'manual_scan';
  openPorts?: number[];
  status: 'new' | 'investigating' | 'trusted' | 'blocked';
  notes?: string;
}

export type TrayOperationalMode = 'standby' | 'watching' | 'scanning' | 'alert';
export type WindowsServiceRuntimeState = 'running' | 'stopped' | 'not_installed' | 'unknown';

export interface TrayAlertPolicy {
  notifyOnIntruder: boolean;
  notifyOnIpConflict: boolean;
  notifyOnMassOffline: boolean;
  massOfflineMinCount: number;
  massOfflineDropPercent: number;
  dedupCooldownMinutes: number;
  dndEnabled: boolean;
  dndUntilMs: number;
  quietHoursEnabled: boolean;
  quietStart: string;
  quietEnd: string;
  silentBoot: boolean;
}

export interface TrayScheduleSummary {
  id: string;
  name: string;
  enabled: boolean;
  subnet: string;
  start: number;
  end: number;
  intervalMinutes: number;
  nextRunMs?: number;
  lastRunMs?: number;
  autoSaveSnapshot?: boolean;
}

export interface TrayEventRecord {
  id: string;
  timestampMs: number;
  type: 'intruder' | 'ip_conflict' | 'mass_offline' | 'scheduler' | 'system' | string;
  severity: 'critical' | 'warning' | 'info' | string;
  title: string;
  message: string;
  ip?: string;
  mac?: string;
  notified: boolean;
  suppressedBy?: '' | 'cooldown' | 'dnd' | 'rule_off' | string;
  source?: string;
}

export interface TrayPendingAction {
  id: string;
  action:
    | 'quick_scan'
    | 'toggle_watch'
    | 'toggle_scheduler_pause'
    | 'run_schedule_now'
    | 'toggle_dnd'
    | 'open_intruder_log'
    | 'open_scheduler'
    | string;
  payload?: string;
  timestampMs: number;
}

export interface TrayRuntimeSnapshot {
  mode: TrayOperationalMode;
  watchEnabled: boolean;
  watchIntervalSeconds: number;
  schedulerPaused: boolean;
  activeScheduleCount: number;
  nextScheduleName?: string;
  nextScheduleAtMs?: number;
  isScanning: boolean;
  scanProgressPercent: number;
  activeDeviceCount: number;
  intruderCount: number;
  conflictCount: number;
  lastScanAtMs?: number;
  statusMessage: string;
  subnet: string;
  startIp: number;
  endIp: number;
  windowConnected: boolean;
  runningInTrayMode: boolean;
  runningAsService: boolean;
  serviceState: WindowsServiceRuntimeState;
  autoStartEnabled: boolean;
  dndActive: boolean;
  policy: TrayAlertPolicy;
  schedules?: TrayScheduleSummary[];
  recentEvents: TrayEventRecord[];
  pendingActions?: TrayPendingAction[];
  trustedKeysCount: number;
  lastAutonomousSweepMs?: number;
}

export interface SubnetProfile {
  id: string;
  label: string;
  subnet: string;
  start: number;
  end: number;
  vlanId?: string;
  cidr?: string;
  gatewayIp?: string;
  interfaceName?: string;
  type?: 'physical' | 'virtual' | 'vpn' | 'custom' | 'other';
  pinned?: boolean;
  lastScannedAt?: number;
  activeCount: number;
  realConflictCount: number;
  proxyArpCount: number;
  intruderCount: number;
}

export interface DiscoveredSubnetCandidate {
  id: string;
  subnet: string;
  start: number;
  end: number;
  cidr: string;
  gatewayIp: string;
  interfaceName: string;
  interfaceIp: string;
  vlanHint?: string;
  type: 'physical' | 'virtual' | 'loopback' | 'vpn' | 'other' | string;
  status: 'up' | 'down' | string;
  isDefault: boolean;
}

export interface MultiSubnetBatchState {
  isRunning: boolean;
  queueIds: string[];
  completedIds: string[];
  currentProfileId: string | null;
  startedAt: number | null;
}

export interface PacketInspectionResult {
  ip: string;
  ttl: number;
  estimatedInitialTtl: number;
  estimatedHops: number;
  tcpHandshakeMs: number;
  tcpProbePort: number;
  tcpWindowHint: number;
  osGuess: string;
  confidence: number;
  sampleCount: number;
  rttMinMs: number;
  rttAvgMs: number;
  rttMaxMs: number;
  jitterMs: number;
  arpConsistent: boolean;
  liveMac: string;
  spoofAlert?: string;
  npcapAvailable: boolean;
  capturedVia: string;
}

export type TopologyNodeTier = 'gateway' | 'infra' | 'endpoint' | 'vm';
export type TopologyEdgeRelation =
  | 'uplink'
  | 'proxy_arp_alias'
  | 'conflict_alert'
  | 'soft_trust_link'
  | 'intruder_link'
  | 'physical_port'
  | 'switch_uplink'
  | 'switch_to_switch'
  | 'virtual_host_link'
  | 'l3_next_hop'
  | 'trace_hop';

export type TopologyLinkOrigin =
  | 'gateway'
  | 'snmp_fdb'
  | 'lldp_uplink'
  | 'l2_lldp_passive'
  | 'unmanaged_hub'
  | 'vm_host'
  | 'l3_hop'
  | 'proxy_arp';

export type TopologyRiskState = 'normal' | 'conflict' | 'proxy_arp' | 'soft_trust' | 'intruder';

export interface TopologyNode {
  id: string;
  ip: string;
  label: string;
  mac?: string;
  vendor?: string;
  deviceType?: string;
  tier: TopologyNodeTier;
  riskState: TopologyRiskState;
  latencyMs?: number;
  openPorts?: number[];
  openPortCount: number;
  anomalyMask?: number;
  reason?: string;
  vlanTag?: string;
  isHost?: boolean;
  isActive?: boolean;
  switchIp?: string;
  switchName?: string;
  switchPort?: string;
  switchModel?: string;
  switchVendor?: string;
  switchFamily?: string;
  switchOsVersion?: string;
  switchSerial?: string;
  vlanId?: number;
  voiceVlanId?: number;
  speedMbps?: number;
  poePowerWatts?: number;
  lagParentPort?: string;
  isUplink?: boolean;
  isSwitch?: boolean;
  isUnmanagedHub?: boolean;
  isCustomUnmanagedHub?: boolean;
  hubPlacementId?: string;
  hubSourceMethod?: UnmanagedHubDetectionMethod;
  hubModelHint?: string;
  hubPortName?: string;
  parentSwitchIp?: string;
  attachedDeviceCount?: number;
  parentIp?: string;
  hopDepth?: number;
  linkOrigin?: TopologyLinkOrigin;
  childCount?: number;
  remotePort?: string;
  isVirtualHost?: boolean;
  isTraceHop?: boolean;
  isTraceTimeout?: boolean;
  traceHopNumber?: number;
  liveStatus?: 'reachable' | 'timeout' | 'target';
  liveRttMs?: number;
  liveCheckedAtMs?: number;
}

export type UnmanagedHubDetectionMethod =
  | 'snmp_fdb_multi_mac'
  | 'passive_l2_anomaly'
  | 'infra_hub_device'
  | 'arp_shared_mac_probe'
  | 'subnet_segment_probe'
  | 'manual_intermediate';

export type UnmanagedHubConfidence = 'high' | 'medium' | 'manual';

export interface UnmanagedHubCandidate {
  id: string;
  label: string;
  parentIp: string;
  upstreamPort?: string;
  childIps: string[];
  existingDeviceIp?: string;
  detectedBy: UnmanagedHubDetectionMethod;
  confidence: UnmanagedHubConfidence;
  speedMbps?: number;
  learnedMacCount?: number;
  portAlias?: string;
  modelHint?: string;
  inferenceScore?: number;
  signals?: string[];
  evidenceKo: string;
  evidenceEn: string;
}

export interface UnmanagedHubPlacement {
  id: string;
  label: string;
  parentIp: string;
  upstreamPort?: string;
  childIps: string[];
  existingDeviceIp?: string;
  speedMbps?: number;
  modelHint?: string;
  source: UnmanagedHubDetectionMethod | 'manual';
  evidence?: string;
  createdAt: number;
  updatedAt: number;
}

export interface NativeUnmanagedHubProbeResult {
  success: boolean;
  probeLatencyMs: number;
  localLinkSpeedMbps?: number;
  duplicateMacGroups: Array<{
    mac: string;
    ips: string[];
    vendor?: string;
    likelyBridgeOrHub: boolean;
  }>;
  l2AnomalyCount: number;
  l2SwitchHints: Array<{
    switchName: string;
    managementIp?: string;
    portId: string;
    protocol: string;
  }>;
  switchDeviceCandidates: Array<{
    ip: string;
    mac?: string;
    hostname?: string;
    vendor?: string;
    reason: string;
  }>;
  error?: string;
}

export interface TopologyEdge {
  id: string;
  fromIp: string;
  toIp: string;
  relation: TopologyEdgeRelation;
  label?: string;
  switchIp?: string;
  switchPort?: string;
  localPort?: string;
  remotePort?: string;
  vlanId?: number;
  speedMbps?: number;
  isUplink?: boolean;
  linkOrigin?: TopologyLinkOrigin;
  latencyMs?: number;
}

export interface TopologyTraceHop {
  hopNumber: number;
  ip?: string;
  hostname?: string;
  rttMs?: number;
  timedOut: boolean;
  status: 'reachable' | 'timeout' | 'target';
  isPrivate?: boolean;
  isTarget?: boolean;
  lastCheckedMs?: number;
}

export interface TopologyTraceResult {
  success: boolean;
  targetIp: string;
  gatewayIp?: string;
  probeMethod: string;
  maxHops: number;
  totalDurationMs: number;
  reached: boolean;
  executedAt: number;
  hops: TopologyTraceHop[];
  error?: string;
}

export interface TopologyHopProbeEntry {
  ip: string;
  reachable: boolean;
  rttMs?: number;
  hostname?: string;
  method: string;
  checkedAtMs: number;
}

export interface TopologyHopProbeResponse {
  success: boolean;
  checkedAtMs: number;
  results: TopologyHopProbeEntry[];
  error?: string;
}

export interface TopologyGraphPayload {
  subnet: string;
  vlanTag?: string;
  gatewayIp: string;
  nodes: TopologyNode[];
  edges: TopologyEdge[];
  engine: string;
  elapsedMicroseconds: number;
  summary?: NativeTopologyGuardResult | null;
}

// ============================================================================
// v2.7.0 Network Engineering & Switch/Subnet Expansion Types
// ============================================================================

export interface CIDRBlock {
  index: number;
  label: string;
  subnet: string;
  start: number;
  end: number;
  hostCount: number;
  networkIp: string;
  broadcastIp: string;
}

export interface CIDRScanPlan {
  normalizedCidr: string;
  prefixLen: number;
  networkIp: string;
  broadcastIp: string;
  totalHosts: number;
  blocks: CIDRBlock[];
}

export type TimelineEventType =
  | 'FIRST_SEEN'
  | 'ONLINE'
  | 'OFFLINE'
  | 'IP_CHANGED'
  | 'PORT_OPENED'
  | 'PORT_CLOSED'
  | 'VENDOR_OR_HOST_UPDATED'
  | 'SWITCH_PORT_MOVED';

export interface TimelineEvent {
  id: string;
  timestampMs: number;
  deviceKey: string;
  ip: string;
  previousIp?: string;
  mac?: string;
  hostname?: string;
  vendor?: string;
  eventType: TimelineEventType;
  summary: string;
  details?: Record<string, string | number | boolean | number[]>;
}

export interface DeviceTimelineResponse {
  success: boolean;
  deviceKey: string;
  ip?: string;
  mac?: string;
  tier: LicenseTier;
  retentionDays: number;
  truncatedByTier: boolean;
  totalMatched: number;
  events: TimelineEvent[];
}

export type SnmpProtocolVersion = 'v1' | 'v2c' | 'v3';
export type SnmpV3SecurityLevel = 'noAuthNoPriv' | 'authNoPriv' | 'authPriv';

export interface SnmpL2CredentialInput {
  ip: string;
  name?: string;
  version: SnmpProtocolVersion;
  community?: string;
  fallbackCommunities?: string[];
  v3Username?: string;
  v3SecLevel?: SnmpV3SecurityLevel;
  v3AuthProto?: 'MD5' | 'SHA' | 'SHA256';
  v3AuthPass?: string;
  v3PrivProto?: 'DES' | 'AES' | 'AES256';
  v3PrivPass?: string;
  v3ContextName?: string;
  profileId?: string;
  fallbackProfileIds?: string[];
  saveInMemoryVault?: boolean;
}

export interface SnmpAuthProfileInput {
  id?: string;
  name: string;
  version: SnmpProtocolVersion;
  community?: string;
  fallbackCommunities?: string[];
  v3Username?: string;
  v3SecLevel?: SnmpV3SecurityLevel;
  v3AuthProto?: 'MD5' | 'SHA' | 'SHA256';
  v3AuthPass?: string;
  v3PrivProto?: 'DES' | 'AES' | 'AES256';
  v3PrivPass?: string;
  v3ContextName?: string;
}

export interface SnmpAuthProfileSummary {
  id: string;
  name: string;
  version: SnmpProtocolVersion | string;
  v3SecLevel?: string;
  v3AuthProto?: string;
  v3PrivProto?: string;
  v3ContextName?: string;
  fallbackCount?: number;
  hasCredential: boolean;
  updatedAtMs: number;
}

export interface SnmpL2PortMapping {
  mac: string;
  ip?: string;
  hostname?: string;
  vendor?: string;
  switchIp: string;
  switchName: string;
  ifIndex: number;
  portName: string;
  vlanId?: number;
  operStatus?: 'up' | 'down' | 'unknown';
  speedMbps?: number;
  macCountOnPort: number;
  isUplink: boolean;
  hasLldpNeighbor?: boolean;
  isUnmanagedHubSuspect?: boolean;
}

export interface SnmpHubPortInfo {
  ifIndex: number;
  portName: string;
  normalizedPort?: string;
  ifDescr?: string;
  alias?: string;
  macAddress?: string;
  adminStatus?: 'up' | 'down' | 'testing' | 'unknown';
  operStatus: 'up' | 'down' | 'unknown';
  speedMbps: number;
  nativeVlanId?: number;
  taggedVlanIds?: number[];
  isTrunk?: boolean;
  isUplink?: boolean;
  isLagMember?: boolean;
  lagParentPort?: string;
  hasLldpNeighbor?: boolean;
  isUnmanagedHubSuspect?: boolean;
  macCount: number;
  inOctets?: number;
  outOctets?: number;
  inErrors?: number;
  outErrors?: number;
  inDiscards?: number;
  outDiscards?: number;
  poeStatus?: 'disabled' | 'searching' | 'delivering' | 'fault' | 'other';
  poePowerMw?: number;
  duplex?: 'full' | 'half' | 'unknown';
  opticalRxDbm?: number;
  opticalTxDbm?: number;
  opticalSource?: 'entity_sensor' | 'juniper_dom' | 'huawei_dom';
  tdrStatus?: string;
  tdrLengthMeters?: number;
  fcsErrors?: number;
  alignmentErrors?: number;
  lateCollisions?: number;
}

export interface SnmpHubVlanInfo {
  vlanId: number;
  name?: string;
  portCount: number;
  macCount: number;
}

export interface SnmpHubArpEntry {
  ip: string;
  mac: string;
  ifIndex?: number;
  portName?: string;
  entryType?: 'dynamic' | 'static' | 'local' | 'other';
  hostname?: string;
  inLocalScan?: boolean;
}

export interface SnmpHubRouteEntry {
  destination: string;
  mask: string;
  cidr: string;
  nextHop: string;
  ifIndex?: number;
  portName?: string;
  protocol?: 'local' | 'static' | 'rip' | 'ospf' | 'bgp' | 'icmp' | 'other';
  routeType?: 'direct' | 'indirect' | 'local' | 'other';
  metric?: number;
}

export interface SnmpL2LldpNeighbor {
  protocol?: 'lldp' | 'cdp' | 'edp' | 'fdp' | 'mndp';
  localIfIndex?: number;
  localPort: string;
  remoteSysName: string;
  remotePort: string;
  remotePortDesc?: string;
  remoteManagementIp?: string;
  remotePlatform?: string;
}

export interface SnmpL2SwitchSummary {
  switchIp: string;
  sysName: string;
  sysDescr?: string;
  sysObjectId?: string;
  vendorId?: number;
  vendorName?: string;
  productFamily?: string;
  hardwareModel?: string;
  firmwareVersion?: string;
  serialNumber?: string;
  stackMemberCount?: number;
  perVlanWalkUsed?: boolean;
  polledVlanIds?: number[];
  vlanFdbPartial?: boolean;
  deviceRole?: 'l2_switch' | 'l3_switch' | 'router';
  snmpVersion?: string;
  uptimeSeconds?: number;
  ipForwarding?: boolean;
  totalPorts: number;
  upPortCount?: number;
  mappedMacCount: number;
  totalFdbCount?: number;
  totalArpCount?: number;
  totalRouteCount?: number;
  uplinkPorts: string[];
  lldpNeighbors: SnmpL2LldpNeighbor[];
  ports?: SnmpHubPortInfo[];
  vlans?: SnmpHubVlanInfo[];
  fdbEntries?: SnmpL2PortMapping[];
  arpEntries?: SnmpHubArpEntry[];
  routes?: SnmpHubRouteEntry[];
  poeBudgetWatts?: number;
  poeAllocatedWatts?: number;
  matchedProfileName?: string;
  error?: string;
  durationMs: number;
  polledAtMs?: number;
}

export interface SnmpL2MappingResult {
  success: boolean;
  mappedAtMs: number;
  switches: SnmpL2SwitchSummary[];
  mappings: SnmpL2PortMapping[];
  hostMapByIp: Record<string, SnmpL2PortMapping>;
  error?: string;
}

export type BatchQueueActionType =
  | 'batch_wol'
  | 'batch_ping'
  | 'batch_remote_probe'
  | 'batch_remote_launch';

export type BatchQueueTargetStatus =
  | 'pending'
  | 'running'
  | 'success'
  | 'failed'
  | 'verified_online'
  | 'skipped'
  | 'cancelled';

export interface BatchQueueTarget {
  id: string;
  ip: string;
  mac?: string;
  hostname?: string;
  port?: number;
  protocol?: string;
  status: BatchQueueTargetStatus;
  latencyMs?: number;
  message?: string;
  attempts: number;
  updatedAtMs: number;
}

export interface BatchQueueJob {
  id: string;
  action: BatchQueueActionType;
  label: string;
  status: 'queued' | 'running' | 'completed' | 'cancelled' | 'partial_failed';
  concurrency: number;
  delayMs: number;
  verifyWake?: boolean;
  verifyDelaySec?: number;
  createdAtMs: number;
  startedAtMs?: number;
  finishedAtMs?: number;
  totalTargets: number;
  completedCount: number;
  successCount: number;
  failedCount: number;
  targets: BatchQueueTarget[];
}

export interface ResolvedFeatureGates {
  isProOrHigher: boolean;
  isEnterprise: boolean;
  visualGrid: boolean;
  fastPing: boolean;
  ouiLookup: boolean;
  deepPortAudit: boolean;
  snapshotDiff: boolean;
  autoScheduler: boolean;
  autoReportArchive: boolean;
  reportAuditExport: boolean;
  reportExcelWorkbook: boolean;
  reportExcelFullWorkbook: boolean;
  reportBrandingLogo: boolean;
  reportDiffCompare: boolean;
  remoteBootWoL: boolean;
  intruderGuard: boolean;
  multiSubnetUnlimited: boolean;
  multiSubnetSwitch: boolean;
  multiSubnetBatchSweep: boolean;
  topologyMapBasic: boolean;
  topologySecurityPro: boolean;
  packetInspectBasic: boolean;
  packetContinuousGuard: boolean;
  maxSubnets: number;
  variableCidrPro: boolean;
  variableCidrEnterprise: boolean;
  deviceTimelinePro: boolean;
  snmpL2Mapping: boolean;
  batchOpsQueue: boolean;
  maxCidrPrefix: number;
  timelineRetentionDays: number;
  snmpL2MaxSwitches: number;
  batchQueueMaxTargets: number;
}

export type EntitlementGateKey =
  | 'visualGrid'
  | 'ouiLookup'
  | 'basicExport'
  | 'multiSubnetBasic'
  | 'topologyBasic'
  | 'packetInspectBasic'
  | 'autoScheduler'
  | 'multiSubnetBatchSweep'
  | 'topologySecurityPro'
  | 'snapshotDiff'
  | 'deepPortAudit'
  | 'reportAuditExport'
  | 'reportExcelFullWorkbook'
  | 'reportBrandingLogo'
  | 'intruderGuard'
  | 'remoteBootWoL'
  | 'variableCidrPro'
  | 'deviceTimelinePro'
  | 'snmpL2Mapping'
  | 'batchOpsQueue';

export interface FeatureCatalogEntry {
  key: EntitlementGateKey;
  tier: 'free' | 'pro';
  labelKo: string;
  labelEn: string;
  scopeKo: string;
  scopeEn: string;
}

export interface TrialHistoryInfo {
  used: boolean;
  activatedAt?: string;
  expiresAt?: string;
}

export type L2NeighborProbeStatus =
  | 'ok'
  | 'no_frames'
  | 'npcap_required'
  | 'permission_required'
  | 'pktmon_busy'
  | 'unsupported'
  | 'error';

export interface L2NeighborAdvertisement {
  protocol: 'lldp' | 'cdp' | 'edp' | 'fdp' | 'mndp';
  protocolDetail?: string;
  adapterName: string;
  adapterIp?: string;
  adapterMac?: string;
  switchName: string;
  switchDescr?: string;
  switchModel?: string;
  vendorName?: string;
  hardwareModel?: string;
  firmwareRev?: string;
  serialNumber?: string;
  assetId?: string;
  medDeviceClass?: string;
  chassisId?: string;
  portId: string;
  portDescr?: string;
  portSpeedMbps?: number;
  managementIp?: string;
  nativeVlanId?: number;
  voiceVlanId?: number;
  poePowerWatts?: number;
  poePowerSource?: string;
  ttlSeconds?: number;
  uptimeSeconds?: number;
  sourceMac?: string;
  captureBackend?: string;
  observedAtMs: number;
}

export interface L2NeighborProbeResponse {
  success: boolean;
  status: L2NeighborProbeStatus;
  neighbors: L2NeighborAdvertisement[];
  primaryNeighbor?: L2NeighborAdvertisement;
  npcapAvailable: boolean;
  rawL2Available?: boolean;
  mndpAvailable?: boolean;
  activeBackend?: string;
  isAdmin?: boolean;
  pktmonAvailable?: boolean;
  fromCache?: boolean;
  cacheAgeMs?: number;
  capturedProtocols?: string[];
  durationMs: number;
  lastProbedAtMs: number;
  hint?: string;
  error?: string;
}

export type LocalAttachmentSource =
  | 'lldp_passive'
  | 'cdp_passive'
  | 'edp_passive'
  | 'fdp_passive'
  | 'mndp_passive'
  | 'snmp_fdb';

export interface LocalAttachmentUplinkHop {
  hopType: 'my_pc' | 'unmanaged_hub' | 'access_switch' | 'distribution_switch' | 'core_router';
  label: string;
  ip?: string;
  vendor?: string;
  model?: string;
  localPort?: string;
  remotePort?: string;
  protocol?: string;
}

export interface LocalAttachmentInfo {
  source: LocalAttachmentSource;
  hubName: string;
  hubIp?: string;
  hubVendor?: string;
  hubFamily?: string;
  hubModel?: string;
  hubOsVersion?: string;
  hubSerial?: string;
  protocolLabel?: string;
  portName: string;
  portDescr?: string;
  vlanId?: number;
  voiceVlanId?: number;
  speedMbps?: number;
  poePowerWatts?: number;
  lagParentPort?: string;
  adapterName?: string;
  adapterIp?: string;
  adapterMac?: string;
  viaUnmanagedHub?: boolean;
  uplinkChain?: LocalAttachmentUplinkHop[];
  observedAtMs: number;
}

