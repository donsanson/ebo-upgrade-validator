// Words and tones shown on the Binding Studio screen (from the 4.0 UI labels).

export const SCENARIO_LABELS = Object.freeze({
  tcp_to_iv: {
    label: "Modbus read → internal variables",
    help: "Modbus TCP/RTU device points into AV/BV",
    source: "Modbus device",
    destination: "Internal variable folder",
  },
  device_status_to_iv: {
    label: "Device status → internal variable",
    help: "Device communication Status into a BV",
    source: "Modbus device",
    destination: "Internal variable folder",
  },
  iv_to_local: {
    label: "Internal variables → Modbus local",
    help: "Publish AV/BV to a local (slave) device",
    source: "Internal variable folder",
    destination: "Modbus local folder",
  },
  iv_to_output: {
    label: "Internal variable → Modbus command",
    help: "BV writes a Modbus BinaryOutput (explicit only)",
    source: "Internal variable folder",
    destination: "Modbus device",
  },
});

export const STATUS_LABELS = Object.freeze({
  proposed: { label: "Proposed", tone: "info" },
  already_bound: { label: "Already bound", tone: "ok" },
  occupied: { label: "Occupied, preserved", tone: "neutral" },
  ambiguous: { label: "Ambiguous", tone: "warn" },
  unmatched: { label: "Unmatched", tone: "warn" },
  upstream_not_established: { label: "Upstream missing", tone: "error" },
  cycle: { label: "Feedback cycle", tone: "error" },
  unsupported_role: { label: "Unsupported role", tone: "error" },
});

export const SEVERITY_LABELS = Object.freeze({
  blocker: { label: "Blocker", tone: "error" },
  error: { label: "Error", tone: "error" },
  warning: { label: "Warning", tone: "warn" },
  info: { label: "Info", tone: "info" },
});

export const CATEGORY_LABELS = Object.freeze({
  graph: "Reference graph",
  exports: "Exports",
  references: "References",
  modbus: "Modbus bindings",
  modbus_config: "Modbus configuration",
  internal: "Internal variables",
  graphics: "Graphics",
  programs: "Programs",
  alarms: "Alarms",
  trends: "Trend logs",
  modbus_read: "Modbus reads",
  modbus_write: "Modbus writes",
  other: "Other",
});

/** Last `keep` tokens of a path with a leading ellipsis. */
export const shortPath = (path, keep = 3) => (path.length > keep ? "…/" + path.slice(-keep).join("/") : "/" + path.join("/"));
