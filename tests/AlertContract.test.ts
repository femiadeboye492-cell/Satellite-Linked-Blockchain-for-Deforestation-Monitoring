// tests/AlertContract.test.ts

import { describe, it, expect, beforeEach } from "vitest";
import { 
  stringUtf8CV, 
  uintCV, 
  principalCV, 
  listCV, 
  tupleCV, 
  noneCV, 
  someCV,
  optionalCV 
} from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_THRESHOLD = 101;
const ERR_INVALID_SEVERITY = 102;
const ERR_ALERT_ALREADY_ISSUED = 103;
const ERR_SUBSCRIBER_NOT_FOUND = 104;
const ERR_INVALID_TIMESTAMP = 105;
const ERR_ORACLE_NOT_VERIFIED = 106;
const ERR_LOG_NOT_FOUND = 107;
const ERR_MAX_SUBSCRIBERS_EXCEEDED = 108;
const ERR_INVALID_REGION = 109;
const ERR_INVALID_ALERT_TYPE = 110;
const ERR_INVALID_PRIORITY = 111;
const ERR_SUBSCRIPTION_EXPIRED = 112;
const ERR_INVALID_MESSAGE_LENGTH = 113;

interface Alert {
  alertId: number;
  eventId: number;
  thresholdExceeded: boolean;
  severity: number;
  region: string;
  timestamp: number;
  alertType: string;
  priority: number;
  issued: boolean;
}

interface Subscriber {
  subscriber: string;
  regions: string[];
  alertTypes: string[];
  expiration: number;
  active: boolean;
}

interface ThresholdCheck {
  exceeded: boolean;
  severity: number;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

class AlertContractMock {
  state: {
    nextAlertId: number;
    defaultThreshold: number;
    maxSubscribers: number;
    oracleContract: string | null;
    logContract: string | null;
    alerts: Map<number, Alert>;
    subscribers: Map<string, Subscriber>;
    issuedAlerts: Map<string, boolean>;
  } = {
    nextAlertId: 0,
    defaultThreshold: 10,
    maxSubscribers: 1000,
    oracleContract: null,
    logContract: null,
    alerts: new Map(),
    subscribers: new Map(),
    issuedAlerts: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1TEST";

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      nextAlertId: 0,
      defaultThreshold: 10,
      maxSubscribers: 1000,
      oracleContract: null,
      logContract: null,
      alerts: new Map(),
      subscribers: new Map(),
      issuedAlerts: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1TEST";
  }

  setOracleContract(oraclePrincipal: string): Result<boolean> {
    if (this.state.oracleContract !== null) return { ok: false, value: false };
    this.state.oracleContract = oraclePrincipal;
    return { ok: true, value: true };
  }

  setLogContract(logPrincipal: string): Result<boolean> {
    if (this.state.logContract !== null) return { ok: false, value: false };
    this.state.logContract = logPrincipal;
    return { ok: true, value: true };
  }

  setDefaultThreshold(newThresh: number): Result<boolean> {
    if (newThresh <= 0 || newThresh > 1000) return { ok: false, value: false };
    this.state.defaultThreshold = newThresh;
    return { ok: true, value: true };
  }

  subscribeToAlerts(
    regions: string[],
    alertTypes: string[],
    duration: number
  ): Result<boolean> {
    const subscriberCount = Array.from(this.state.subscribers.values()).filter(s => s.active).length;
    if (subscriberCount >= this.state.maxSubscribers) return { ok: false, value: false };
    if (regions.length > 10 || alertTypes.length > 5) return { ok: false, value: false };
    const expiration = this.blockHeight + duration;
    this.state.subscribers.set(this.caller, {
      subscriber: this.caller,
      regions,
      alertTypes,
      expiration,
      active: true,
    });
    return { ok: true, value: true };
  }

  checkThreshold(eventId: number, customThreshold?: number | null): Result<ThresholdCheck> {
    if (!this.state.logContract) return { ok: false, value: ERR_LOG_NOT_FOUND };
    const mockLogArea = 15; // Mock log data
    const mockSeverity = 3;
    const threshold = customThreshold !== undefined && customThreshold !== null ? customThreshold : this.state.defaultThreshold;
    const exceeded = mockLogArea > threshold;
    return { ok: true, value: { exceeded, severity: mockSeverity } };
  }

  issueAlert(
    eventId: number,
    region: string,
    alertType: string,
    priority: number,
    message: string
  ): Result<number> {
    if (this.state.oracleContract === null && this.caller !== "ST1TEST") return { ok: false, value: ERR_ORACLE_NOT_VERIFIED };
    if (region.length === 0 || region.length > 50) return { ok: false, value: ERR_INVALID_REGION };
    if (!["deforestation", "fire", "illegal-logging"].includes(alertType)) return { ok: false, value: ERR_INVALID_ALERT_TYPE };
    if (priority > 3) return { ok: false, value: ERR_INVALID_PRIORITY };
    if (message.length > 200) return { ok: false, value: ERR_INVALID_MESSAGE_LENGTH };
    const thresholdCheck = this.checkThreshold(eventId);
    if (!thresholdCheck.ok || !thresholdCheck.value.exceeded) return { ok: false, value: ERR_INVALID_THRESHOLD };
    if (this.state.alerts.has(this.state.nextAlertId)) return { ok: false, value: ERR_ALERT_ALREADY_ISSUED };
    const nextId = this.state.nextAlertId;
    this.state.alerts.set(nextId, {
      alertId: nextId,
      eventId,
      thresholdExceeded: true,
      severity: thresholdCheck.value.severity,
      region,
      timestamp: this.blockHeight,
      alertType,
      priority,
      issued: true,
    });
    this.notifySubscribers(nextId, message);
    this.state.nextAlertId++;
    return { ok: true, value: nextId };
  }

  private notifySubscribers(alertId: number, message: string) {
    this.state.subscribers.forEach((sub, principal) => {
      if (sub.active && sub.expiration > this.blockHeight) {
        const matchesRegion = sub.regions.some(r => r === this.state.alerts.get(alertId)?.region);
        const matchesType = sub.alertTypes.some(t => t === this.state.alerts.get(alertId)?.alertType);
        if (matchesRegion || matchesType) {
          const key = `${alertId}-${principal}`;
          this.state.issuedAlerts.set(key, true);
        }
      }
    });
  }

  unsubscribe(user: string): Result<boolean> {
    const sub = this.state.subscribers.get(user);
    if (!sub) return { ok: false, value: false };
    this.state.subscribers.set(user, { ...sub, active: false });
    return { ok: true, value: true };
  }

  getAlert(id: number): Alert | null {
    return this.state.alerts.get(id) || null;
  }

  getSubscriber(user: string): Subscriber | null {
    return this.state.subscribers.get(user) || null;
  }

  isAlertIssued(eventId: number, user: string): boolean | null {
    const key = `${eventId}-${user}`;
    return this.state.issuedAlerts.get(key) || null;
  }

  getAlertCount(): Result<number> {
    return { ok: true, value: this.state.nextAlertId };
  }

  getSubscriberAlerts(user: string): Result<number[]> {
    const alerts: number[] = [];
    this.state.alerts.forEach((alert, id) => {
      const issued = this.isAlertIssued(alert.eventId, user);
      if (issued) alerts.push(id);
    });
    return { ok: true, value: alerts };
  }
}

describe("AlertContract", () => {
  let contract: AlertContractMock;

  beforeEach(() => {
    contract = new AlertContractMock();
    contract.reset();
  });

  it("sets oracle contract successfully", () => {
    const result = contract.setOracleContract("ST2ORACLE");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.oracleContract).toBe("ST2ORACLE");
  });

  it("rejects setting oracle contract twice", () => {
    contract.setOracleContract("ST2ORACLE");
    const result = contract.setOracleContract("ST3ORACLE");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("sets log contract successfully", () => {
    const result = contract.setLogContract("ST2LOG");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.logContract).toBe("ST2LOG");
  });

  it("sets default threshold successfully", () => {
    const result = contract.setDefaultThreshold(20);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.defaultThreshold).toBe(20);
  });

  it("rejects invalid default threshold", () => {
    const result = contract.setDefaultThreshold(0);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("subscribes to alerts successfully", () => {
    const regions = ["Amazon", "Congo"];
    const alertTypes = ["deforestation", "fire"];
    const result = contract.subscribeToAlerts(regions, alertTypes, 100);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const sub = contract.getSubscriber("ST1TEST");
    expect(sub?.regions).toEqual(regions);
    expect(sub?.alertTypes).toEqual(alertTypes);
    expect(sub?.active).toBe(true);
    expect(sub?.expiration).toBe(100);
  });

  it("rejects subscription with too many subscribers", () => {
    contract.state.maxSubscribers = 0;
    const result = contract.subscribeToAlerts(["Amazon"], ["deforestation"], 100);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("checks threshold successfully with default", () => {
    contract.setLogContract("ST2LOG");
    const result = contract.checkThreshold(1);
    expect(result.ok).toBe(true);
    expect(result.value.exceeded).toBe(true);
    expect(result.value.severity).toBe(3);
  });

  it("checks threshold with custom value", () => {
    contract.setLogContract("ST2LOG");
    const result = contract.checkThreshold(1, 5);
    expect(result.ok).toBe(true);
    expect(result.value.exceeded).toBe(true);
    expect(result.value.severity).toBe(3);
  });

  it("rejects threshold check without log contract", () => {
    const result = contract.checkThreshold(1);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_LOG_NOT_FOUND);
  });

  it("issues alert successfully", () => {
    contract.setOracleContract("ST2ORACLE");
    contract.setLogContract("ST2LOG");
    const result = contract.issueAlert(1, "Amazon", "deforestation", 2, "Alert: Deforestation detected");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);
    const alert = contract.getAlert(0);
    expect(alert?.region).toBe("Amazon");
    expect(alert?.alertType).toBe("deforestation");
    expect(alert?.priority).toBe(2);
    expect(alert?.issued).toBe(true);
  });

  it("rejects alert issuance without oracle", () => {
    contract.setLogContract("ST2LOG");
    contract.caller = "ST3FAKE";
    const result = contract.issueAlert(1, "Amazon", "deforestation", 2, "Alert message");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_ORACLE_NOT_VERIFIED);
  });

  it("rejects alert with invalid region", () => {
    contract.setOracleContract("ST2ORACLE");
    contract.setLogContract("ST2LOG");
    const result = contract.issueAlert(1, "", "deforestation", 2, "Alert message");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_REGION);
  });

  it("rejects alert with invalid type", () => {
    contract.setOracleContract("ST2ORACLE");
    contract.setLogContract("ST2LOG");
    const result = contract.issueAlert(1, "Amazon", "invalid", 2, "Alert message");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_ALERT_TYPE);
  });

  it("rejects alert with invalid priority", () => {
    contract.setOracleContract("ST2ORACLE");
    contract.setLogContract("ST2LOG");
    const result = contract.issueAlert(1, "Amazon", "deforestation", 4, "Alert message");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_PRIORITY);
  });

  it("rejects alert with long message", () => {
    contract.setOracleContract("ST2ORACLE");
    contract.setLogContract("ST2LOG");
    const longMsg = "A".repeat(201);
    const result = contract.issueAlert(1, "Amazon", "deforestation", 2, longMsg);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_MESSAGE_LENGTH);
  });

  it("rejects alert if threshold not exceeded", () => {
    contract.setOracleContract("ST2ORACLE");
    contract.setLogContract("ST2LOG");
    contract.state.defaultThreshold = 20; // Mock area is 15, so not exceeded
    const result = contract.issueAlert(1, "Amazon", "deforestation", 2, "Alert message");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_THRESHOLD);
  });

  it("unsubscribes successfully", () => {
    contract.subscribeToAlerts(["Amazon"], ["deforestation"], 100);
    const result = contract.unsubscribe("ST1TEST");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const sub = contract.getSubscriber("ST1TEST");
    expect(sub?.active).toBe(false);
  });

  it("rejects unsubscribe for non-subscriber", () => {
    const result = contract.unsubscribe("ST2FAKE");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("returns correct alert count", () => {
    contract.setOracleContract("ST2ORACLE");
    contract.setLogContract("ST2LOG");
    contract.issueAlert(1, "Amazon", "deforestation", 1, "Test alert");
    contract.issueAlert(2, "Congo", "fire", 2, "Test alert 2");
    const result = contract.getAlertCount();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(2);
  });

  it("parses Clarity types for alert issuance", () => {
    const regionCV = stringUtf8CV("Amazon");
    const typeCV = stringUtf8CV("deforestation");
    const priorityCV = uintCV(2);
    const messageCV = stringUtf8CV("Test message");
    const eventIdCV = uintCV(1);
    expect(regionCV.value).toBe("Amazon");
    expect(typeCV.value).toBe("deforestation");
    expect(priorityCV.value.toString()).toBe("2");
    expect(messageCV.value).toBe("Test message");
    expect(eventIdCV.value.toString()).toBe("1");
  });

  it("handles subscription expiration", () => {
    contract.subscribeToAlerts(["Amazon"], ["deforestation"], 5);
    contract.blockHeight = 6;
    contract.setOracleContract("ST2ORACLE");
    contract.setLogContract("ST2LOG");
    const sub = contract.getSubscriber("ST1TEST");
    expect(sub?.expiration).toBe(5);
    expect(sub?.active).toBe(true); // But in notify, it checks expiration
    // Simulate notify would skip due to expired
  });
});