// Builds small synthetic .xbk backups (no real site data) for the tests.

const SCHEMA = `
CREATE TABLE ObjectType(Id INTEGER PRIMARY KEY, Name TEXT, DisplayName TEXT, Description TEXT, Icon TEXT, Base TEXT, IsAbstract INTEGER, DefaultProperty TEXT, Version INTEGER);
CREATE TABLE ObjectTypeAncestor(Id INTEGER PRIMARY KEY, ChildId INTEGER, AncestorId INTEGER);
CREATE TABLE UnitCategory (Id INTEGER PRIMARY KEY, Name TEXT, DisplayName TEXT, Description TEXT, Icon TEXT, DefaultSI_UnitId INTEGER, DefaultUS_UnitId INTEGER);
CREATE TABLE Unit (Id INTEGER, UnitCategoryId INTEGER, Name TEXT, DisplayName TEXT, Description TEXT, ConversionFactor REAL, TypeSystem INTEGER, PrefixFactor INTEGER, PRIMARY KEY(UnitCategoryId, Id));
CREATE TABLE PropertyType (Id INTEGER PRIMARY KEY, Name TEXT, DisplayName TEXT, Description TEXT, Icon TEXT, Base TEXT, RegExp TEXT, IsAbstract INTEGER, IsTranslated INTEGER, EnumType INTEGER);
CREATE TABLE EnumItem (Id INTEGER PRIMARY KEY, PropertyTypeId INTEGER, Value INTEGER, Name TEXT);
CREATE TABLE Property (Id INTEGER PRIMARY KEY, ObjectTypeId INTEGER, PropertyClass INTEGER, Name TEXT, DisplayName TEXT, Description TEXT, TypeName TEXT, UnitId INTEGER, GroupNo INTEGER, Visibility INTEGER, Scope INTEGER, Uniqueness INTEGER, InitValue TEXT, InitValueDataType INTEGER, IsInitValueNull INTEGER, VRTInitValue TEXT, VRTInitValueDataType INTEGER, IsVRTInitValueNull INTEGER, VRTPriority INTEGER, VRTRetainLevel INTEGER, ObjectFilter TEXT, ParameterFlags INTEGER, VariableFlags INTEGER);
CREATE TABLE ObjectInstance (Id INTEGER PRIMARY KEY AUTOINCREMENT, ParentId INTEGER, TypeName TEXT, NAME TEXT, DESCR TEXT, OIFLAGS INTEGER, ObjectChangeFlags INTEGER, GUID TEXT, LASTMOD INTEGER, VERSION INTEGER);
CREATE TABLE ObjectInstancePath (Id INTEGER PRIMARY KEY, Path TEXT, MarkForDelete INTEGER);
CREATE TABLE PropertyInstance (Id INTEGER PRIMARY KEY AUTOINCREMENT, ObjectInstanceId INTEGER, Name TEXT, PropertyClass INTEGER, TypeName TEXT, UnitId INTEGER, DataType INTEGER, IntValue INTEGER, RealValue REAL, StringValue TEXT, NullIs INTEGER, IsTypeNameConfigured INTEGER, IsReadOnly INTEGER, VrtVariableReference INTEGER, VrtRetainLevel INTEGER, Flags INTEGER);
CREATE TABLE ConfiguredVariableValue (ObjectInstanceId INTEGER, Name TEXT, DataType INTEGER, IntValue INTEGER, RealValue REAL, StringValue TEXT, NullIs INTEGER, PRIMARY KEY (ObjectInstanceId, Name));
CREATE TABLE ForcedVariables (ObjectInstanceId INTEGER, Name TEXT, DataType INTEGER, IntValue INTEGER, RealValue REAL, StringValue TEXT, NullIs INTEGER, PRIMARY KEY (ObjectInstanceId, Name));
CREATE TABLE BindingEntry (Id INTEGER PRIMARY KEY AUTOINCREMENT, SubjectId INTEGER, SubjectPropertyId INTEGER, TargetId INTEGER, TargetProperty TEXT, Locked INTEGER, Disabled INTEGER, ValidState INTEGER, InvalidCode INTEGER, TransferState INTEGER, TransferRate INTEGER, DeltaFilter REAL, Retransmit INTEGER, ForeignReference TEXT);
`;

const TYPES = [
  [1, "server.AS-P", "Automation Server", ""],
  [2, "system.base.Folder", "Folder", ""],
  [3, "io.point.CurrentInput", "Current input", "io.point.IOPoint"],
  [4, "io.point.IOPoint", "IO point", ""],
  [5, "server.point.AV", "Analog Value", ""],
  [6, "script.Program", "Script Program", ""],
  [7, "system.placeholder.Nonexist", "Placeholder", ""],
];

/**
 * @param {object} v variation: { revision, scale, setpoint, script, dropTrend, binding, forced, udtType }
 */
export async function makeBackup(env, v) {
  const db = new env.SQL.Database();
  db.exec(SCHEMA);
  const udtType = v.udtType;
  for (const [id, name, disp, base] of [...TYPES, [8, udtType, "Script Program", "script.Program"]])
    db.run("insert into ObjectType(Id,Name,DisplayName,Base) values (?,?,?,?)", [id, name, disp, base]);
  db.run("insert into ObjectTypeAncestor(ChildId,AncestorId) values (3,4),(8,6)");
  db.run("insert into UnitCategory(Id,Name) values (1,'none'),(6,'current'),(26,'pressure')");
  db.run("insert into Unit values (1,1,'NoUnit','NoUnit','',1,2,1),(1,6,'A','A','',1,2,1),(3,26,'kPa','kPa','',1,2,1)");
  db.run("insert into PropertyType(Id,Name,Base,EnumType) values (1,'io.pt.InputChannelEnum','system.pt.Int8',1)");
  db.run("insert into EnumItem(PropertyTypeId,Value,Name) values (1,1,'In1'),(1,2,'In2')");
  const kPa = 26 * 65536 + 3,
    mA = (0xfd << 24) | (6 << 16) | 1 | 0;
  db.run(
    `insert into Property(ObjectTypeId,PropertyClass,Name,DisplayName,TypeName,UnitId,InitValue,InitValueDataType,IsInitValueNull,IsVRTInitValueNull) values
    (3,0,'EngTopOfScale','Engineering scale top','system.pt.Float',?, '0',4,0,1),
    (3,0,'ElecTopOfScale','Electrical scale top','system.pt.Float',?, '20',4,0,1),
    (3,0,'InputChannelNumber','Channel','io.pt.InputChannelEnum',65537,'1',2,0,1),
    (5,6,'Value','Value','system.pt.Double',65537,null,0,1,1),
    (8,0,'File','File','system.pt.String',65537,null,6,1,1),
    (8,6,'Input1','Input1','system.pt.Float',65537,null,0,1,1)`,
    [kPa, mA],
  );

  let id = 0;
  const obj = (parent, type, name, descr = "") => {
    db.run("insert into ObjectInstance(Id,ParentId,TypeName,NAME,DESCR) values (?,?,?,?,?)", [++id, parent, type, name, descr]);
    return id;
  };
  const prop = (oid, name, cls, tn, unit, dt, iv, rv, sv) => {
    db.run(
      "insert into PropertyInstance(ObjectInstanceId,Name,PropertyClass,TypeName,UnitId,DataType,IntValue,RealValue,StringValue,NullIs) values (?,?,?,?,?,?,?,?,?,0)",
      [oid, name, cls, tn, unit, dt, iv, rv, sv],
    );
    return db.exec("select last_insert_rowid()")[0].values[0][0];
  };
  const root = obj(0, "server.AS-P", "~", "Test server");
  const io = obj(root, "system.base.Folder", "IO Bus");
  const app = obj(root, "system.base.Folder", "Application");
  const pt = obj(io, "io.point.CurrentInput", "PT-01", "Supply pressure");
  prop(pt, "EngTopOfScale", 0, "system.pt.Float", kPa, 4, null, v.scale, null);
  prop(pt, "InputChannelNumber", 0, "io.pt.InputChannelEnum", 65537, 2, 2, null, null);
  const sp = obj(app, "server.point.AV", "Setpoint", "Pressure setpoint");
  const spValue = prop(sp, "Value", 6, "system.pt.Double", 65537, 0, null, null, null);
  db.run("insert into ConfiguredVariableValue values (?,?,?,?,?,?,0)", [sp, "Value", 5, null, v.setpoint, null]);
  if (v.forced) db.run("insert into ForcedVariables values (?,?,?,?,?,?,0)", [sp, "Value", 5, null, 1, null]);
  if (!v.dropTrend) obj(app, "server.point.AV", "Trend helper", "Only in old");
  const prog = obj(app, udtType, "Control");
  const progIn = prop(prog, "Input1", 6, "system.pt.Float", 65537, 0, null, null, null);
  if (v.binding)
    db.run("insert into BindingEntry(SubjectId,SubjectPropertyId,TargetId,TargetProperty,Disabled) values (?,?,?,?,0)", [
      prog,
      progIn,
      pt,
      "Value",
    ]);
  void spValue;

  const zip = new env.JSZip();
  zip.file(`${v.revision}.serverrevision`, "");
  zip.file("20260101-000000.backuptime", "");
  zip.file("_Site_Servers_AS1.servername", "");
  zip.file("server.AS-P.servertype", "");
  zip.file("Configuration/configuration.db", db.export());
  const code = Buffer.from(v.script).toString("base64");
  const pe = `<PEObject Version="1"><Code Version="1">${code}</Code></PEObject>`
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
  const stem = udtType.split(".").pop();
  const folder = udtType.startsWith("private.") ? "UDT/pr/private/" : "UDT/pu/udt/x/";
  zip.file(
    `${folder}${stem}.xml`,
    `<ObjectType Name="${udtType}" Base="script.Program"><Parameter Name="File"><InitValue Value="${pe}"/></Parameter></ObjectType>`,
  );
  db.close();
  return zip.generateAsync({ type: "uint8array" });
}
