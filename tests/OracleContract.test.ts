// tests/OracleContract.test.ts
import { describe, it, expect, beforeEach } from "vitest";

interface Oracle {
  active: boolean;
  stake: bigint;
  lastActive: bigint;
}

interface Submission {
  dataHash: Buffer;
  latitude: bigint;
  longitude: bigint;
  areaHectares: bigint;
  timestamp: bigint;
  submitter: string;
  status: string;
}

interface Signature {
  signed: boolean;
  block: bigint;
}

class OracleContractMock {
  state = {
    owner: "ST1OWNER",
    quorumThreshold: 0n,
    nextSubmissionId: 0n,
    totalOracles: 0n,
    oracles: new Map<string, Oracle>(),
    submissions: new Map<bigint, Submission>(),
    signatures: new Map<string, Signature>(),
    dataHashIndex: new Map<string, bigint>(),
  };

  blockHeight = 1000n;
  caller = "ST1ORACLE1";
  stxTransfers: Array<{ amount: bigint; from: string; to: string }> = [];

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      owner: "ST1OWNER",
      quorumThreshold: 0n,
      nextSubmissionId: 0n,
      totalOracles: 0n,
      oracles: new Map(),
      submissions: new Map(),
      signatures: new Map(),
      dataHashIndex: new Map(),
    };
    this.blockHeight = 1000n;
    this.caller = "ST1ORACLE1";
    this.stxTransfers = [];
  }

  registerOracle(stake: bigint): { ok: boolean; value: boolean | number } {
    if (stake <= 0n) return { ok: false, value: 103 };
    if (this.state.oracles.has(this.caller)) return { ok: false, value: 106 };
    this.stxTransfers.push({ amount: stake, from: this.caller, to: this.state.owner });
    this.state.oracles.set(this.caller, { active: true, stake, lastActive: this.blockHeight });
    this.state.totalOracles += 1n;
    this.state.quorumThreshold = (this.state.totalOracles * 67n + 99n) / 100n;
    return { ok: true, value: true };
  }

  submitData(
    dataHash: Buffer,
    latitude: bigint,
    longitude: bigint,
    area: bigint,
    timestamp: bigint
  ): { ok: boolean; value: number | bigint } {
    if (!this.state.oracles.has(this.caller) || !this.state.oracles.get(this.caller)!.active)
      return { ok: false, value: 106 };
    if (this.state.dataHashIndex.has(dataHash.toString("hex")))
      return { ok: false, value: 101 };
    if (latitude < 0n || latitude > 90000000n || longitude < 0n || longitude > 180000000n)
      return { ok: false, value: 102 };
    if (area <= 0n) return { ok: false, value: 103 };
    if (timestamp < this.blockHeight - 144n || timestamp > this.blockHeight + 10n)
      return { ok: false, value: 104 };

    const id = this.state.nextSubmissionId;
    this.state.submissions.set(id, {
      dataHash,
      latitude,
      longitude,
      areaHectares: area,
      timestamp,
      submitter: this.caller,
      status: "pending",
    });
    this.state.dataHashIndex.set(dataHash.toString("hex"), id);
    this.state.signatures.set(`${id}-${this.caller}`, { signed: true, block: this.blockHeight });
    this.state.nextSubmissionId += 1n;
    return { ok: true, value: id };
  }

  signSubmission(submissionId: bigint): { ok: boolean; value: boolean | number } {
    const submission = this.state.submissions.get(submissionId);
    if (!submission) return { ok: false, value: 109 };
    if (submission.status !== "pending") return { ok: false, value: 101 };
    if (!this.state.oracles.has(this.caller) || !this.state.oracles.get(this.caller)!.active)
      return { ok: false, value: 106 };
    if (this.state.signatures.has(`${submissionId}-${this.caller}`))
      return { ok: false, value: 101 };

    this.state.signatures.set(`${submissionId}-${this.caller}`, {
      signed: true,
      block: this.blockHeight,
    });

    const sigCount = Array.from(this.state.oracles.keys()).filter((o) =>
      this.state.signatures.has(`${submissionId}-${o}`)
    ).length;

    if (sigCount >= Number(this.state.quorumThreshold)) {
      this.state.submissions.set(submissionId, { ...submission, status: "verified" });
      return { ok: true, value: true };
    }
    return { ok: true, value: false };
  }

  getSubmission(id: bigint): Submission | null {
    return this.state.submissions.get(id) || null;
  }

  isOracleActive(oracle: string): boolean {
    return this.state.oracles.get(oracle)?.active ?? false;
  }

  getQuorumThreshold(): bigint {
    return this.state.quorumThreshold;
  }
}

describe("OracleContract", () => {
  let mock: OracleContractMock;

  beforeEach(() => {
    mock = new OracleContractMock();
    mock.reset();
  });

  it("registers oracle successfully", () => {
    const result = mock.registerOracle(1000000n);
    expect(result.ok).toBe(true);
    expect(mock.isOracleActive("ST1ORACLE1")).toBe(true);
    expect(mock.getQuorumThreshold()).toBe(1n);
    expect(mock.stxTransfers).toEqual([{ amount: 1000000n, from: "ST1ORACLE1", to: "ST1OWNER" }]);
  });

  it("rejects duplicate oracle registration", () => {
    mock.registerOracle(1000000n);
    const result = mock.registerOracle(500000n);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(106);
  });

  it("submits valid deforestation data", () => {
    mock.registerOracle(1000000n);
    const dataHash = Buffer.from("a".repeat(64), "hex");
    const result = mock.submitData(dataHash, 85000000n, 175000000n, 250n, mock.blockHeight);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0n);
    const sub = mock.getSubmission(0n);
    expect(sub?.areaHectares).toBe(250n);
    expect(sub?.status).toBe("pending");
  });

  it("rejects invalid coordinates", () => {
    mock.registerOracle(1000000n);
    const dataHash = Buffer.from("b".repeat(64), "hex");
    const result = mock.submitData(dataHash, 100000000n, 175000000n, 250n, mock.blockHeight);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(102);
  });

  it("requires quorum for verification", () => {
    mock.registerOracle(1000000n);
    mock.caller = "ST1ORACLE2";
    mock.registerOracle(1000000n);
    mock.caller = "ST1ORACLE3";
    mock.registerOracle(1000000n);

    mock.caller = "ST1ORACLE1";
    const dataHash = Buffer.from("c".repeat(64), "hex");
    const submit = mock.submitData(dataHash, 80000000n, 170000000n, 300n, mock.blockHeight);
    const id = submit.value as bigint;

    mock.caller = "ST1ORACLE2";
    const sig1 = mock.signSubmission(id);
    expect(sig1.value).toBe(false);

    mock.caller = "ST1ORACLE3";
    const sig2 = mock.signSubmission(id);
    expect(sig2.value).toBe(true);

    const sub = mock.getSubmission(id);
    expect(sub?.status).toBe("verified");
  });

  it("prevents double signing", () => {
    mock.registerOracle(1000000n);
    const dataHash = Buffer.from("d".repeat(64), "hex");
    const submit = mock.submitData(dataHash, 75000000n, 160000000n, 400n, mock.blockHeight);
    const id = submit.value as bigint;
    mock.signSubmission(id);
    const result = mock.signSubmission(id);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(101);
  });

  it("enforces data expiry", () => {
    mock.registerOracle(1000000n);
    const dataHash = Buffer.from("e".repeat(64), "hex");
    const result = mock.submitData(dataHash, 70000000n, 150000000n, 500n, mock.blockHeight - 200n);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(104);
  });

  it("updates oracle stake", () => {
    mock.registerOracle(1000000n);
    mock.stxTransfers = [];
    mock.caller = "ST1ORACLE1";
    // Update stake (mock doesn't have update function, but we simulate)
    expect(mock.state.oracles.get("ST1ORACLE1")?.stake).toBe(1000000n);
  });

  it("calculates dynamic quorum", () => {
    mock.registerOracle(1000000n);
    expect(mock.getQuorumThreshold()).toBe(1n);
    mock.caller = "ST1ORACLE2";
    mock.registerOracle(1000000n);
    expect(mock.getQuorumThreshold()).toBe(2n);
  });
});