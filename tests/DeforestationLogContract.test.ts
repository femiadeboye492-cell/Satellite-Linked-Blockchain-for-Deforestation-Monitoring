import { describe, it, expect, beforeEach } from "vitest";

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_DATA_HASH = 102;
const ERR_INVALID_COORDS = 103;
const ERR_INVALID_AREA = 104;
const ERR_INVALID_SEVERITY = 105;
const ERR_INVALID_SATELLITE_SOURCE = 107;
const ERR_INVALID_CONFIDENCE = 108;
const ERR_INVALID_REGION = 109;
const ERR_EVENT_ALREADY_EXISTS = 110;
const ERR_EVENT_NOT_FOUND = 111;
const ERR_MAX_EVENTS_EXCEEDED = 114;
const ERR_AUTHORITY_NOT_VERIFIED = 116;
const ERR_INVALID_ORACLE = 119;

interface OkResult<T> {
  ok: true;
  value: T;
}

interface ErrResult {
  ok: false;
  value: bigint;
}

type Result<T> = OkResult<T> | ErrResult;

interface Event {
  dataHash: Uint8Array;
  coords: { lat: bigint; long: bigint };
  area: bigint;
  severity: bigint;
  timestamp: bigint;
  satelliteSource: string;
  confidence: bigint;
  region: string;
  status: boolean;
  verifier: string;
}

interface EventUpdate {
  updateSeverity: bigint;
  updateConfidence: bigint;
  updateTimestamp: bigint;
  updater: string;
}

class DeforestationLogContractMock {
  state: {
    nextEventId: bigint;
    maxEvents: bigint;
    creationFee: bigint;
    authorityContract: string | null;
    oraclePrincipal: string | null;
    verifierPrincipal: string | null;
    events: Map<bigint, Event>;
    eventsByRegion: Map<string, bigint[]>;
    eventUpdates: Map<bigint, EventUpdate>;
  } = {
    nextEventId: 0n,
    maxEvents: 100000n,
    creationFee: 500n,
    authorityContract: null,
    oraclePrincipal: null,
    verifierPrincipal: null,
    events: new Map(),
    eventsByRegion: new Map(),
    eventUpdates: new Map(),
  };
  blockHeight: bigint = 0n;
  caller: string = "ST1TEST";
  stxTransfers: Array<{ amount: bigint; from: string; to: string | null }> = [];

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      nextEventId: 0n,
      maxEvents: 100000n,
      creationFee: 500n,
      authorityContract: null,
      oraclePrincipal: null,
      verifierPrincipal: null,
      events: new Map(),
      eventsByRegion: new Map(),
      eventUpdates: new Map(),
    };
    this.blockHeight = 0n;
    this.caller = "ST1TEST";
    this.stxTransfers = [];
  }

  private arraysEqual(a: Uint8Array, b: Uint8Array): boolean {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) return false;
    }
    return true;
  }

  setAuthorityContract(contractPrincipal: string): Result<boolean> {
    if (contractPrincipal === "SP000000000000000000002Q6VF78") {
      return { ok: false, value: BigInt(ERR_NOT_AUTHORIZED) };
    }
    if (this.state.authorityContract !== null) {
      return { ok: false, value: BigInt(ERR_AUTHORITY_NOT_VERIFIED) };
    }
    this.state.authorityContract = contractPrincipal;
    return { ok: true, value: true };
  }

  setOraclePrincipal(oracle: string): Result<boolean> {
    if (oracle === "SP000000000000000000002Q6VF78") {
      return { ok: false, value: BigInt(ERR_NOT_AUTHORIZED) };
    }
    if (this.state.authorityContract === null) {
      return { ok: false, value: BigInt(ERR_AUTHORITY_NOT_VERIFIED) };
    }
    if (this.caller !== this.state.authorityContract) {
      return { ok: false, value: BigInt(ERR_NOT_AUTHORIZED) };
    }
    this.state.oraclePrincipal = oracle;
    return { ok: true, value: true };
  }

  setVerifierPrincipal(verifier: string): Result<boolean> {
    if (verifier === "SP000000000000000000002Q6VF78") {
      return { ok: false, value: BigInt(ERR_NOT_AUTHORIZED) };
    }
    if (this.state.authorityContract === null) {
      return { ok: false, value: BigInt(ERR_AUTHORITY_NOT_VERIFIED) };
    }
    if (this.caller !== this.state.authorityContract) {
      return { ok: false, value: BigInt(ERR_NOT_AUTHORIZED) };
    }
    this.state.verifierPrincipal = verifier;
    return { ok: true, value: true };
  }

  setMaxEvents(newMax: bigint): Result<boolean> {
    if (newMax <= 0n) return { ok: false, value: BigInt(ERR_MAX_EVENTS_EXCEEDED) };
    if (this.state.authorityContract === null) return { ok: false, value: BigInt(ERR_AUTHORITY_NOT_VERIFIED) };
    if (this.caller !== this.state.authorityContract) return { ok: false, value: BigInt(ERR_NOT_AUTHORIZED) };
    this.state.maxEvents = newMax;
    return { ok: true, value: true };
  }

  setCreationFee(newFee: bigint): Result<boolean> {
    if (newFee < 0n) return { ok: false, value: BigInt(ERR_NOT_AUTHORIZED) };
    if (this.state.authorityContract === null) return { ok: false, value: BigInt(ERR_AUTHORITY_NOT_VERIFIED) };
    if (this.caller !== this.state.authorityContract) return { ok: false, value: BigInt(ERR_NOT_AUTHORIZED) };
    this.state.creationFee = newFee;
    return { ok: true, value: true };
  }

  logEvent(
    dataHash: Uint8Array,
    coords: { lat: bigint; long: bigint },
    area: bigint,
    severity: bigint,
    satelliteSource: string,
    confidence: bigint,
    region: string
  ): Result<bigint> {
    if (this.state.nextEventId >= this.state.maxEvents) return { ok: false, value: BigInt(ERR_MAX_EVENTS_EXCEEDED) };
    if (this.state.oraclePrincipal === null) return { ok: false, value: BigInt(ERR_INVALID_ORACLE) };
    if (this.caller !== this.state.oraclePrincipal) return { ok: false, value: BigInt(ERR_NOT_AUTHORIZED) };
    if (dataHash.length !== 32) return { ok: false, value: BigInt(ERR_INVALID_DATA_HASH) };
    if (coords.lat < -90n || coords.lat > 90n || coords.long < -180n || coords.long > 180n) return { ok: false, value: BigInt(ERR_INVALID_COORDS) };
    if (area <= 0n) return { ok: false, value: BigInt(ERR_INVALID_AREA) };
    if (severity < 1n || severity > 10n) return { ok: false, value: BigInt(ERR_INVALID_SEVERITY) };
    if (satelliteSource.length === 0 || satelliteSource.length > 50) return { ok: false, value: BigInt(ERR_INVALID_SATELLITE_SOURCE) };
    if (confidence < 0n || confidence > 100n) return { ok: false, value: BigInt(ERR_INVALID_CONFIDENCE) };
    if (region.length === 0 || region.length > 100) return { ok: false, value: BigInt(ERR_INVALID_REGION) };
    if (this.state.authorityContract === null) return { ok: false, value: BigInt(ERR_AUTHORITY_NOT_VERIFIED) };
    for (const [, event] of this.state.events) {
      if (this.arraysEqual(event.dataHash, dataHash)) return { ok: false, value: BigInt(ERR_EVENT_ALREADY_EXISTS) };
    }

    this.stxTransfers.push({ amount: this.state.creationFee, from: this.caller, to: this.state.authorityContract });

    const id = this.state.nextEventId;
    const event: Event = {
      dataHash,
      coords,
      area,
      severity,
      timestamp: this.blockHeight,
      satelliteSource,
      confidence,
      region,
      status: true,
      verifier: this.caller,
    };
    this.state.events.set(id, event);
    const regionEvents = this.state.eventsByRegion.get(region) || [];
    regionEvents.push(id);
    if (regionEvents.length > 1000) regionEvents.shift();
    this.state.eventsByRegion.set(region, regionEvents);
    this.state.nextEventId++;
    return { ok: true, value: id };
  }

  getEvent(id: bigint): Event | null {
    return this.state.events.get(id) || null;
  }

  updateEvent(id: bigint, updateSeverity: bigint, updateConfidence: bigint): Result<boolean> {
    const event = this.state.events.get(id);
    if (!event) return { ok: false, value: BigInt(ERR_EVENT_NOT_FOUND) };
    if (event.verifier !== this.caller) return { ok: false, value: BigInt(ERR_NOT_AUTHORIZED) };
    if (updateSeverity < 1n || updateSeverity > 10n) return { ok: false, value: BigInt(ERR_INVALID_SEVERITY) };
    if (updateConfidence < 0n || updateConfidence > 100n) return { ok: false, value: BigInt(ERR_INVALID_CONFIDENCE) };

    const updated: Event = {
      ...event,
      severity: updateSeverity,
      confidence: updateConfidence,
      timestamp: this.blockHeight,
    };
    this.state.events.set(id, updated);
    this.state.eventUpdates.set(id, {
      updateSeverity,
      updateConfidence,
      updateTimestamp: this.blockHeight,
      updater: this.caller,
    });
    return { ok: true, value: true };
  }

  getEventCount(): Result<bigint> {
    return { ok: true, value: this.state.nextEventId };
  }

  checkEventExistence(dataHash: Uint8Array): Result<boolean> {
    for (const [, event] of this.state.events) {
      if (this.arraysEqual(event.dataHash, dataHash)) return { ok: true, value: true };
    }
    return { ok: true, value: false };
  }
}

describe("DeforestationLogContract", () => {
  let contract: DeforestationLogContractMock;

  beforeEach(() => {
    contract = new DeforestationLogContractMock();
    contract.reset();
  });

  it("logs an event successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.caller = "ST2TEST";
    contract.setOraclePrincipal("ST3ORACLE");
    contract.caller = "ST3ORACLE";
    const dataHash = new Uint8Array(32).fill(1);
    const coords = { lat: 10n, long: 20n };
    const result = contract.logEvent(dataHash, coords, 100n, 5n, "Landsat", 90n, "Amazon");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toBe(0n);
    }

    const event = contract.getEvent(0n);
    expect(event?.dataHash).toEqual(dataHash);
    expect(event?.coords).toEqual(coords);
    expect(event?.area).toBe(100n);
    expect(event?.severity).toBe(5n);
    expect(event?.satelliteSource).toBe("Landsat");
    expect(event?.confidence).toBe(90n);
    expect(event?.region).toBe("Amazon");
    expect(contract.stxTransfers).toEqual([{ amount: 500n, from: "ST3ORACLE", to: "ST2TEST" }]);
  });

  it("rejects duplicate event hashes", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.caller = "ST2TEST";
    contract.setOraclePrincipal("ST3ORACLE");
    contract.caller = "ST3ORACLE";
    const dataHash = new Uint8Array(32).fill(1);
    contract.logEvent(dataHash, { lat: 10n, long: 20n }, 100n, 5n, "Landsat", 90n, "Amazon");
    const result = contract.logEvent(dataHash, { lat: 15n, long: 25n }, 200n, 6n, "Sentinel", 95n, "Congo");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.value).toBe(BigInt(ERR_EVENT_ALREADY_EXISTS));
    }
  });

  it("rejects non-oracle caller", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.caller = "ST2TEST";
    contract.setOraclePrincipal("ST3ORACLE");
    contract.caller = "ST4FAKE";
    const dataHash = new Uint8Array(32).fill(1);
    const result = contract.logEvent(dataHash, { lat: 10n, long: 20n }, 100n, 5n, "Landsat", 90n, "Amazon");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.value).toBe(BigInt(ERR_NOT_AUTHORIZED));
    }
  });

  it("rejects event log without authority contract", () => {
    contract.state.oraclePrincipal = "ST3ORACLE";
    contract.caller = "ST3ORACLE";
    const dataHash = new Uint8Array(32).fill(1);
    const result = contract.logEvent(dataHash, { lat: 10n, long: 20n }, 100n, 5n, "Landsat", 90n, "Amazon");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.value).toBe(BigInt(ERR_AUTHORITY_NOT_VERIFIED));
    }
  });

  it("rejects invalid severity", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.caller = "ST2TEST";
    contract.setOraclePrincipal("ST3ORACLE");
    contract.caller = "ST3ORACLE";
    const dataHash = new Uint8Array(32).fill(1);
    const result = contract.logEvent(dataHash, { lat: 10n, long: 20n }, 100n, 11n, "Landsat", 90n, "Amazon");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.value).toBe(BigInt(ERR_INVALID_SEVERITY));
    }
  });

  it("rejects invalid area", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.caller = "ST2TEST";
    contract.setOraclePrincipal("ST3ORACLE");
    contract.caller = "ST3ORACLE";
    const dataHash = new Uint8Array(32).fill(1);
    const result = contract.logEvent(dataHash, { lat: 10n, long: 20n }, 0n, 5n, "Landsat", 90n, "Amazon");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.value).toBe(BigInt(ERR_INVALID_AREA));
    }
  });

  it("updates an event successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.caller = "ST2TEST";
    contract.setOraclePrincipal("ST3ORACLE");
    contract.caller = "ST3ORACLE";
    const dataHash = new Uint8Array(32).fill(1);
    contract.logEvent(dataHash, { lat: 10n, long: 20n }, 100n, 5n, "Landsat", 90n, "Amazon");
    const result = contract.updateEvent(0n, 6n, 95n);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toBe(true);
    }
    const event = contract.getEvent(0n);
    expect(event?.severity).toBe(6n);
    expect(event?.confidence).toBe(95n);
    const update = contract.state.eventUpdates.get(0n);
    expect(update?.updateSeverity).toBe(6n);
    expect(update?.updateConfidence).toBe(95n);
    expect(update?.updater).toBe("ST3ORACLE");
  });

  it("rejects update for non-existent event", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.caller = "ST2TEST";
    contract.setOraclePrincipal("ST3ORACLE");
    contract.caller = "ST3ORACLE";
    const result = contract.updateEvent(99n, 6n, 95n);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.value).toBe(BigInt(ERR_EVENT_NOT_FOUND));
    }
  });

  it("rejects update by non-verifier", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.caller = "ST2TEST";
    contract.setOraclePrincipal("ST3ORACLE");
    contract.caller = "ST3ORACLE";
    const dataHash = new Uint8Array(32).fill(1);
    contract.logEvent(dataHash, { lat: 10n, long: 20n }, 100n, 5n, "Landsat", 90n, "Amazon");
    contract.caller = "ST5FAKE";
    const result = contract.updateEvent(0n, 6n, 95n);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.value).toBe(BigInt(ERR_NOT_AUTHORIZED));
    }
  });

  it("sets creation fee successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.caller = "ST2TEST";
    const result = contract.setCreationFee(1000n);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toBe(true);
    }
    expect(contract.state.creationFee).toBe(1000n);
    contract.setOraclePrincipal("ST3ORACLE");
    contract.caller = "ST3ORACLE";
    const dataHash = new Uint8Array(32).fill(1);
    contract.logEvent(dataHash, { lat: 10n, long: 20n }, 100n, 5n, "Landsat", 90n, "Amazon");
    expect(contract.stxTransfers).toEqual([{ amount: 1000n, from: "ST3ORACLE", to: "ST2TEST" }]);
  });

  it("rejects creation fee change without authority", () => {
    const result = contract.setCreationFee(1000n);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.value).toBe(BigInt(ERR_AUTHORITY_NOT_VERIFIED));
    }
  });

  it("returns correct event count", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.caller = "ST2TEST";
    contract.setOraclePrincipal("ST3ORACLE");
    contract.caller = "ST3ORACLE";
    const dataHash1 = new Uint8Array(32).fill(1);
    const dataHash2 = new Uint8Array(32).fill(2);
    contract.logEvent(dataHash1, { lat: 10n, long: 20n }, 100n, 5n, "Landsat", 90n, "Amazon");
    contract.logEvent(dataHash2, { lat: 15n, long: 25n }, 200n, 6n, "Sentinel", 95n, "Congo");
    const result = contract.getEventCount();
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toBe(2n);
    }
  });

  it("checks event existence correctly", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.caller = "ST2TEST";
    contract.setOraclePrincipal("ST3ORACLE");
    contract.caller = "ST3ORACLE";
    const dataHash = new Uint8Array(32).fill(1);
    contract.logEvent(dataHash, { lat: 10n, long: 20n }, 100n, 5n, "Landsat", 90n, "Amazon");
    const result = contract.checkEventExistence(dataHash);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toBe(true);
    }
    const fakeHash = new Uint8Array(32).fill(3);
    const result2 = contract.checkEventExistence(fakeHash);
    expect(result2.ok).toBe(true);
    if (result2.ok) {
      expect(result2.value).toBe(false);
    }
  });

  it("rejects event log with empty region", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.caller = "ST2TEST";
    contract.setOraclePrincipal("ST3ORACLE");
    contract.caller = "ST3ORACLE";
    const dataHash = new Uint8Array(32).fill(1);
    const result = contract.logEvent(dataHash, { lat: 10n, long: 20n }, 100n, 5n, "Landsat", 90n, "");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.value).toBe(BigInt(ERR_INVALID_REGION));
    }
  });

  it("rejects event log with max events exceeded", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.caller = "ST2TEST";
    contract.setOraclePrincipal("ST3ORACLE");
    contract.caller = "ST3ORACLE";
    contract.state.maxEvents = 1n;
    const dataHash1 = new Uint8Array(32).fill(1);
    contract.logEvent(dataHash1, { lat: 10n, long: 20n }, 100n, 5n, "Landsat", 90n, "Amazon");
    const dataHash2 = new Uint8Array(32).fill(2);
    const result = contract.logEvent(dataHash2, { lat: 15n, long: 25n }, 200n, 6n, "Sentinel", 95n, "Congo");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.value).toBe(BigInt(ERR_MAX_EVENTS_EXCEEDED));
    }
  });

  it("sets authority contract successfully", () => {
    const result = contract.setAuthorityContract("ST2TEST");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toBe(true);
    }
    expect(contract.state.authorityContract).toBe("ST2TEST");
  });

  it("rejects invalid authority contract", () => {
    const result = contract.setAuthorityContract("SP000000000000000000002Q6VF78");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.value).toBe(BigInt(ERR_NOT_AUTHORIZED));
    }
  });
});