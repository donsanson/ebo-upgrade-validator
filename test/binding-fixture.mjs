// Synthetic EBO exports for Binding Studio tests (from the 4.0 test suite). No site data.
import { createWorkspace } from "../src/tools/binding-studio/service.js";

export const exportXml = (body, types = "", server = "/Site", version = "7.1.2.171") =>
  new TextEncoder().encode(
    `<?xml version="1.0" encoding="UTF-8"?>\n<ObjectSet ExportMode="Special" Version="${version}">` +
      `<MetaInformation><ServerFullPath Value="${server}"/><SourceVersion Value="${version}"/>` +
      `<RuntimeVersion Value="${version}"/></MetaInformation>${types}<ExportedObjects>${body}</ExportedObjects></ObjectSet>`,
  );

export const workspace = (bodies, names) =>
  createWorkspace(bodies.map((b, i) => ({ name: names?.[i] ?? `in${i}.xml`, bytes: typeof b === "string" ? exportXml(b) : b })));

export const MODBUS =
  '<OI NAME="RTU-A" TYPE="modbus.network.MasterNetwork">' +
  '<OI NAME="FAN-01" TYPE="modbus.network.TCPDevice">' +
  '<OI NAME="SI-01" TYPE="modbus.point.AnalogInput"/><OI NAME="II-01" TYPE="modbus.point.AnalogInput"/>' +
  '<OI NAME="Register 611" TYPE="modbus.point.BitmaskOutputRegister">' +
  '<OI NAME="XA-01" TYPE="modbus.point.BinaryInputBitmask"/></OI>' +
  '<OI NAME="MC-01" TYPE="modbus.point.BinaryOutput"><PI Name="RegisterNumber" Value="601"/></OI>' +
  "</OI></OI>";

export const APP =
  '<OI NAME="Application" TYPE="system.base.Folder"><OI NAME="Interface" TYPE="system.base.Folder">' +
  '<OI NAME="Fan 1" TYPE="system.base.Folder">' +
  '<OI NAME="SI-01_INT" TYPE="server.point.AV"/><OI NAME="II-01_INT" TYPE="server.point.AV"/>' +
  '<OI NAME="XA-01_INT" TYPE="server.point.BV"/>' +
  '<OI NAME="SI-01" TYPE="server.point.AV"/>' +
  '<OI NAME="Device Status" TYPE="server.point.BV"/><OI NAME="MC-01" TYPE="server.point.BV"/>' +
  "</OI></OI></OI>";

export const DEVICE = ["Site", "RTU-A", "FAN-01"];
export const FOLDER = ["Site", "Application", "Interface", "Fan 1"];

// 3.0 workflow fixture: Modbus TCP -> IV -> Modbus local, with a comment and PI to preserve.
export const TWO_HOP = [
  '<OI NAME="Network" TYPE="modbus.network.TCPClientNetwork"><OI NAME="AHU" TYPE="modbus.network.TCPDevice"><OI NAME="Temp" TYPE="modbus.point.AnalogInput"><PI Name="RegisterNumber" Value="12"/></OI></OI></OI>',
  '<OI NAME="AnyApp" TYPE="system.base.Folder"><!--preserve--><?test preserve?><OI NAME="AHU" TYPE="system.base.Folder"><OI NAME="Temp" TYPE="server.point.AV" DESCR="Keep &amp; this"/></OI></OI>',
  '<OI NAME="Local" TYPE="modbus.network.SlaveDevice"><OI NAME="AHU" TYPE="system.base.Folder"><OI NAME="Temp" TYPE="modbus.point.AnalogValue"><PI Name="RegisterNumber" Value="40001"/><PI Name="Value" Value="0"/></OI></OI></OI>',
];

export const TYPES =
  '<Types><ObjectType Name="udt.g" Base="tgml.TGML" DisplayName="AHU graphic">' +
  '<PropertyTab Name="Bindings"><PropertyGroup Name="Bindings">' +
  '<PropertyReference Name="Temp.Value"/><PropertyReference Name="Fan.Value"/></PropertyGroup></PropertyTab>' +
  '<PropertyTab Name="Links"><PropertyGroup Name="Links"><ObjectReference Name="Trend.Link"/></PropertyGroup></PropertyTab>' +
  '</ObjectType><ObjectType Name="udt.p" Base="menta.Program" DisplayName="Ctrl">' +
  '<PropertyTab Name="Inputs"><PropertyGroup Name="Inputs">' +
  '<Variable Name="In1" VariableReference="Application"><Type Value="system.pt.Boolean"/></Variable>' +
  '<Variable Name="In2" VariableReference="Application"><Type Value="system.pt.Double"/></Variable>' +
  '<Variable Name="Run" VariableReference="Application"><Type Value="system.pt.Boolean"/></Variable>' +
  "</PropertyGroup></PropertyTab>" +
  '<PropertyTab Name="Outputs"><PropertyGroup Name="Outputs"><Variable Name="Out1" VariableReference="No"/>' +
  "</PropertyGroup></PropertyTab></ObjectType></Types>";

/** One meter model: three register points and a bitmask register. */
export const meter = (name, powerRegister = "37") =>
  `<OI NAME="${name}" TYPE="modbus.network.TCPDevice"><OI NAME="Group" TYPE="modbus.point.ModbusRegisterGroup">` +
  '<OI NAME="Voltage" TYPE="modbus.point.AnalogInput"><PI Name="RegisterNumber" Value="1"/><PI Name="RegisterType" Value="7"/></OI>' +
  '<OI NAME="Current" TYPE="modbus.point.AnalogInput"><PI Name="RegisterNumber" Value="27"/><PI Name="RegisterType" Value="7"/></OI>' +
  `<OI NAME="Power" TYPE="modbus.point.AnalogInput"><PI Name="RegisterNumber" Value="${powerRegister}"/><PI Name="RegisterType" Value="7"/></OI>` +
  '</OI><OI NAME="Register 611" TYPE="modbus.point.BitmaskOutputRegister"><PI Name="RegisterNumber" Value="611"/>' +
  '<OI NAME="Run" TYPE="modbus.point.BinaryInputBitmask"><PI Name="BitIndex" Value="2"/></OI>' +
  '<OI NAME="Fault" TYPE="modbus.point.BinaryInputBitmask"><PI Name="BitIndex" Value="3"/></OI></OI></OI>';
