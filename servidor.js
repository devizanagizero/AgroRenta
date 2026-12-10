import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { readFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { PeriodoAlquiler } from "./alquiler.js";

const raiz = new URL("./", import.meta.url);
const host = process.env.HOST || "127.0.0.1";
const publica = !["127.0.0.1","localhost","::1"].includes(host);
const urlPublica = process.env.PUBLIC_ORIGIN || process.env.RENDER_EXTERNAL_URL;
const origenPublico = urlPublica ? new URL(urlPublica).origin : null;
if (publica && (!origenPublico?.startsWith("https://") || (process.env.DEMO_PASSWORD || "").length < 12)) {
  throw new Error("Configura PUBLIC_ORIGIN o RENDER_EXTERNAL_URL con HTTPS y DEMO_PASSWORD de al menos 12 caracteres.");
}
const directorioDatos = process.env.DATA_DIR || fileURLToPath(new URL("datos/", raiz));
await mkdir(directorioDatos, { recursive: true });
const db = new DatabaseSync(resolve(directorioDatos,"agrorenta.sqlite"));
db.exec(`
  PRAGMA foreign_keys=ON;
  PRAGMA journal_mode=WAL;
  PRAGMA busy_timeout=3000;
  CREATE TABLE IF NOT EXISTS usuarios (
    id INTEGER PRIMARY KEY, nombre TEXT NOT NULL, correo TEXT NOT NULL UNIQUE COLLATE NOCASE,
    telefono TEXT NOT NULL, municipio TEXT NOT NULL, rol TEXT NOT NULL, clave TEXT NOT NULL, activo INTEGER DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS sesiones (token TEXT PRIMARY KEY, usuario INTEGER REFERENCES usuarios, vence INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS maquinas (
    id INTEGER PRIMARY KEY, propietario INTEGER REFERENCES usuarios, nombre TEXT NOT NULL, tipo TEXT NOT NULL,
    municipio TEXT NOT NULL, tarifa INTEGER NOT NULL CHECK(tarifa>0), ubicacion TEXT, descripcion TEXT NOT NULL,
    fotos TEXT NOT NULL, habilitada INTEGER DEFAULT 1, retirada INTEGER DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS solicitudes (
    id INTEGER PRIMARY KEY, productor INTEGER REFERENCES usuarios, maquina INTEGER REFERENCES maquinas,
    inicio TEXT NOT NULL, fin TEXT NOT NULL, estado TEXT NOT NULL, ficha TEXT NOT NULL, creada TEXT NOT NULL,
    operacion TEXT NOT NULL, UNIQUE(productor,operacion)
  );
  CREATE TABLE IF NOT EXISTS cambios (
    id INTEGER PRIMARY KEY, solicitud INTEGER REFERENCES solicitudes, estado TEXT NOT NULL, fecha TEXT NOT NULL, motivo TEXT NOT NULL
  );
`);
const uno = (sql, ...args) => db.prepare(sql).get(...args);
const todos = (sql, ...args) => db.prepare(sql).all(...args);
const ejecutar = (sql, ...args) => db.prepare(sql).run(...args);
const camposUsuario = "id,nombre,correo,telefono,municipio,rol,activo";
const tipos = ["Tractor agrícola", "Motocultor", "Rotovator", "Arado", "Remolque", "Otro"];
const municipios = ["Soacha", "Sibaté"];
const recursos = new Set(["marca","portada","ingreso","registro","tractor","motocultor","rotovator","tractor-principal","tractor-frente","tractor-lado","tractor-atras"].map(x => "img/" + x + ".webp"));
function exigir(condicion, mensaje, codigo = 400) {
  if (!condicion) throw Object.assign(new Error(mensaje), { codigo });
}
function texto(valor, max = 160, minimo = 1) {
  exigir(typeof valor === "string" && valor.trim().length >= minimo && valor.trim().length <= max, "Revisa los campos y su longitud.");
  return valor.trim();
}
function perfil(datos) {
  const correo = texto(datos.correo, 180).toLowerCase();
  exigir(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo), "Escribe un correo válido.");
  const telefono = texto(datos.telefono, 22);
  exigir(/^[\d\s()+-]{7,22}$/.test(telefono) && telefono.replace(/\D/g,"").length >= 7, "Revisa el teléfono.");
  exigir(municipios.includes(datos.municipio), "Elige Soacha o Sibaté.");
  return [texto(datos.nombre, 90), correo, telefono, datos.municipio];
}
function claveGuardada(clave) {
  const sal = randomBytes(16).toString("hex");
  return sal + "." + scryptSync(clave,sal,64).toString("hex");
}
function rol(usuario, ...roles) {
  exigir(usuario, "Inicia sesión para continuar.", 401);
  exigir(!roles.length || roles.includes(usuario.rol), "Tu cuenta no tiene permiso para esta operación.", 403);
}
function leerMaquinas() {
  return todos("SELECT m.*,u.nombre AS dueno FROM maquinas m JOIN usuarios u ON u.id=m.propietario ORDER BY m.id")
    .map(m => ({...m, fotos: JSON.parse(m.fotos)}));
}
function insertarUsuario(valores, tipo, clave, activo = 1) {
  return Number(ejecutar("INSERT INTO usuarios(nombre,correo,telefono,municipio,rol,clave,activo) VALUES(?,?,?,?,?,?,?)", ...valores,tipo,claveGuardada(clave),activo).lastInsertRowid);
}
class ServicioAlquiler {
  static maquina(id) {
    const m = uno("SELECT m.*,u.nombre AS dueno FROM maquinas m JOIN usuarios u ON u.id=m.propietario WHERE m.id=?",id);
    exigir(m, "Equipo no encontrado.", 404);
    return m;
  }
  static disponible(m, periodo) {
    exigir(m.habilitada && !m.retirada, "El equipo está deshabilitado.");
    const ocupada = uno("SELECT id FROM solicitudes WHERE maquina=? AND estado='Aceptada' AND inicio<=? AND fin>=?",m.id,periodo.fin,periodo.inicio);
    exigir(!ocupada, "El equipo ya está reservado en esas fechas.", 409);
  }
  static cambio(id, estado, motivo) {
    ejecutar("UPDATE solicitudes SET estado=? WHERE id=?",estado,id);
    ejecutar("INSERT INTO cambios(solicitud,estado,fecha,motivo) VALUES(?,?,?,?)",id,estado,new Date().toISOString(),motivo);
  }
  static crear(usuario, datos) {
    rol(usuario, "Productor");
    const llave = texto(datos.operacion, 100);
    const anterior = uno("SELECT id FROM solicitudes WHERE productor=? AND operacion=?",usuario.id,llave);
    if (anterior) return { id: anterior.id };
    const m = this.maquina(datos.id);
    const periodo = new PeriodoAlquiler(datos.inicio,datos.fin);
    this.disponible(m,periodo);
    exigir(datos.tarifa === m.tarifa, "La tarifa cambió. Vuelve al detalle y revisa el total.", 409);
    const ficha = { nombre:m.nombre, municipio:m.municipio, dueno:m.dueno, foto:JSON.parse(m.fotos)[0], tarifa:m.tarifa,
      nombreProductor:usuario.nombre, correo:usuario.correo, telefono:usuario.telefono, municipioProductor:usuario.municipio };
    const id = Number(ejecutar("INSERT INTO solicitudes(productor,maquina,inicio,fin,estado,ficha,creada,operacion) VALUES(?,?,?,?,'Pendiente',?,?,?)",
      usuario.id,m.id,periodo.inicio,periodo.fin,JSON.stringify(ficha),PeriodoAlquiler.hoy(),llave).lastInsertRowid);
    this.cambio(id,"Pendiente","Solicitud enviada al propietario.");
    return { id };
  }
  static decidir(usuario, datos) {
    rol(usuario, "Propietario");
    const s = uno("SELECT * FROM solicitudes WHERE id=?",datos.id);
    exigir(s, "Solicitud no encontrada.", 404);
    const m = this.maquina(s.maquina);
    exigir(m.propietario === usuario.id, "Esta solicitud no pertenece a tus equipos.",403);
    const estado = datos.estado;
    if (estado === "Finalizada") {
      exigir(s.estado === "Aceptada" && s.fin < PeriodoAlquiler.hoy(), "Solo puedes finalizar un alquiler aceptado cuyo periodo ya terminó.");
    } else {
      exigir(s.estado === "Pendiente" && ["Aceptada","Rechazada"].includes(estado), "La solicitud ya fue resuelta o el estado es inválido.");
      if (estado === "Aceptada") {
        this.disponible(m,new PeriodoAlquiler(s.inicio,s.fin));
        const cruces = todos("SELECT id FROM solicitudes WHERE maquina=? AND estado='Pendiente' AND id<>? AND inicio<=? AND fin>=?",m.id,s.id,s.fin,s.inicio);
        for (const otra of cruces) this.cambio(otra.id,"Rechazada","El equipo se reservó para otra solicitud en las mismas fechas.");
      }
    }
    this.cambio(s.id,estado,{Aceptada:"El propietario confirmó la reserva.",Rechazada:"Solicitud rechazada por el propietario.",Finalizada:"Alquiler finalizado por el propietario."}[estado]);
  }
}
function guardarMaquina(usuario,d) {
  rol(usuario,"Propietario");
  if (d.id) {
    const m = ServicioAlquiler.maquina(d.id);
    exigir(m.propietario===usuario.id && !m.retirada,"No puedes editar esta publicación.",403);
  }
  exigir(tipos.includes(d.tipo) && municipios.includes(d.municipio),"Elige un tipo y un municipio válidos.");
  exigir(Number.isSafeInteger(d.tarifa) && d.tarifa>0 && d.tarifa<=1e9,"Escribe una tarifa válida en pesos.");
  exigir(Array.isArray(d.fotos) && d.fotos.length>=1 && d.fotos.length<=6,"Incluye entre una y seis fotografías.");
  for (const foto of d.fotos) exigir(typeof foto==="string" && (recursos.has(foto) || (foto.length<4200000 && /^data:image\/(?:jpeg;base64,\/9j\/|png;base64,iVBORw0KGgo)[A-Za-z0-9+/=]+$/.test(foto))),"Fotografía no válida. Usa JPG o PNG de hasta 3 MB.");
  const vals=[texto(d.nombre,90),d.tipo,d.municipio,d.tarifa,texto(d.ubicacion || "",160,0),texto(d.descripcion,1800),JSON.stringify(d.fotos)];
  if (d.id) ejecutar("UPDATE maquinas SET nombre=?,tipo=?,municipio=?,tarifa=?,ubicacion=?,descripcion=?,fotos=? WHERE id=?",...vals,d.id);
  else return {id:Number(ejecutar("INSERT INTO maquinas(nombre,tipo,municipio,tarifa,ubicacion,descripcion,fotos,propietario) VALUES(?,?,?,?,?,?,?,?)",...vals,usuario.id).lastInsertRowid)};
  return {id:d.id};
}
function estado(usuario) {
  const admin=usuario?.rol==="Administrador";
  const maquinas=leerMaquinas().filter(m=>!m.retirada && (m.habilitada || admin || usuario?.id===m.propietario));
  const solicitudes=usuario ? todos(`SELECT s.* FROM solicitudes s JOIN maquinas m ON m.id=s.maquina
    WHERE s.productor=? OR m.propietario=? ORDER BY s.id DESC`,usuario.id,usuario.id).map(s=>{
    const {operacion,...registro}=s;
    return {...registro,ficha:JSON.parse(s.ficha),historial:todos("SELECT estado,fecha,motivo FROM cambios WHERE solicitud=? ORDER BY id",s.id)};
  }) : [];
  const reservas=todos("SELECT maquina,inicio,fin FROM solicitudes WHERE estado='Aceptada' AND fin>=?",PeriodoAlquiler.hoy());
  return {usuario,maquinas,solicitudes,reservas,tipos,municipios,usuarios:admin ? todos("SELECT "+camposUsuario+" FROM usuarios ORDER BY id") : []};
}
function sesion(id,res) {
  const token = randomBytes(32).toString("hex");
  ejecutar("INSERT INTO sesiones VALUES(?,?,?)",token,id,Date.now()+86400000);
  res.setHeader("Set-Cookie","agrorenta="+token+"; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400"+(publica?"; Secure":""));
}
function accion(nombre,d,usuario,token,res) {
  switch(nombre) {
    case "registro": {
      const vals=perfil(d);
      exigir(["Productor","Propietario"].includes(d.rol),"Selecciona un rol válido.");
      exigir(typeof d.clave==="string" && d.clave.length>=8 && d.clave.length<=128 && d.clave===d.confirmar,"Las contraseñas deben coincidir y tener al menos 8 caracteres.");
      exigir(!uno("SELECT id FROM usuarios WHERE correo=?",vals[1]),"Este correo ya está registrado.");
      insertarUsuario(vals,d.rol,d.clave); break;
    }
    case "ingreso": {
      const u=uno("SELECT * FROM usuarios WHERE correo=?",texto(d.correo,180).toLowerCase());
      exigir(typeof d.clave==="string" && d.clave.length<=128 && u?.activo,"Datos de acceso incorrectos o cuenta inactiva.",401);
      const [sal,hash]=u.clave.split(".");
      exigir(timingSafeEqual(scryptSync(d.clave,sal,64),Buffer.from(hash,"hex")),"Datos de acceso incorrectos.",401);
      sesion(u.id,res); break;
    }
    case "salir":
      ejecutar("DELETE FROM sesiones WHERE token=?",token);
      res.setHeader("Set-Cookie","agrorenta=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0"+(publica?"; Secure":"")); break;
    case "perfil": {
      rol(usuario);
      const vals=perfil(d);
      exigir(!uno("SELECT id FROM usuarios WHERE correo=? AND id<>?",vals[1],usuario.id),"Este correo ya está registrado.");
      ejecutar("UPDATE usuarios SET nombre=?,correo=?,telefono=?,municipio=? WHERE id=?",...vals,usuario.id); break;
    }
    case "maquina": return guardarMaquina(usuario,d);
    case "habilitar": case "retirar": {
      rol(usuario,"Propietario","Administrador");
      const m=ServicioAlquiler.maquina(d.id);
      exigir(!m.retirada && (m.propietario===usuario.id || (nombre==="habilitar" && usuario.rol==="Administrador")),"No puedes modificar esta publicación.",403);
      if (nombre==="habilitar") {
        exigir(typeof d.habilitada==="boolean","Estado no válido.");
        ejecutar("UPDATE maquinas SET habilitada=? WHERE id=?",Number(d.habilitada),m.id);
      } else {
        exigir(!uno("SELECT id FROM solicitudes WHERE maquina=? AND estado='Aceptada'",m.id),"Hay un alquiler aceptado pendiente de finalizar.");
        ejecutar("UPDATE maquinas SET retirada=1,habilitada=0 WHERE id=?",m.id);
        for (const s of todos("SELECT id FROM solicitudes WHERE maquina=? AND estado='Pendiente'",m.id))
          ServicioAlquiler.cambio(s.id,"Rechazada","El propietario retiró la publicación.");
      }
      break;
    }
    case "cuenta":
      rol(usuario,"Administrador");
      exigir(d.id!==usuario.id && uno("SELECT id FROM usuarios WHERE id=?",d.id) && typeof d.activo==="boolean","Selecciona otra cuenta válida.");
      ejecutar("UPDATE usuarios SET activo=? WHERE id=?",Number(d.activo),d.id);
      if (!d.activo) ejecutar("DELETE FROM sesiones WHERE usuario=?",d.id);
      break;
    case "solicitar": return ServicioAlquiler.crear(usuario,d);
    case "decidir": return ServicioAlquiler.decidir(usuario,d);
    default: exigir(false,"Operación desconocida.",404);
  }
}
function transaccion(fn) {
  db.exec("BEGIN IMMEDIATE");
  try { const resultado=fn(); db.exec("COMMIT"); return resultado; }
  catch (err) { db.exec("ROLLBACK"); throw err; }
}
function cargarEjemplos() {
  if (uno("SELECT id FROM usuarios LIMIT 1")) return;
  const ejemplos=[
    ["Carlos Estupiñán","productor","Soacha","Productor",1],["María Rodríguez","maria","Sibaté","Productor",1],
    ["Finca La Esperanza","propietario","Sibaté","Propietario",1],["Pedro Martínez","pedro","Soacha","Propietario",0],
    ["Administrador","admin","Soacha","Administrador",1]
  ];
  for (const [n,c,m,r,a] of ejemplos) insertarUsuario([n,c+"@agrorenta.test","3000000000",m],r,process.env.DEMO_PASSWORD || "Campo2026!",a);
  const tractor=["tractor-principal","tractor-frente","tractor-lado","tractor-atras"];
  const equipos=[
    ["Tractor agrícola","Sibaté",250000,"Para preparación de terrenos y labores de cultivo.",["tractor",...tractor]],
    ["Motocultor","Soacha",120000,"Para trabajar parcelas de menor tamaño.",["motocultor"]],
    ["Rotovator","Sibaté",90000,"Para remover y preparar la tierra.",["rotovator"]]
  ];
  for (const [nombre,municipio,tarifa,descripcion,imgs] of equipos)
    guardarMaquina({id:3,rol:"Propietario"},{nombre,tipo:nombre,municipio,tarifa,descripcion,fotos:imgs.map(x=>"img/"+x+".webp")});
  const fecha = dias => new Date(Date.parse(PeriodoAlquiler.hoy())+dias*86400000).toISOString().slice(0,10);
  for (const [id,maquina,desde,hasta,est] of [[101,1,-18,-16,"Finalizada"],[102,3,-12,-11,"Rechazada"],[103,2,-5,-4,"Aceptada"],[104,1,7,9,"Pendiente"]]) {
    const m=ServicioAlquiler.maquina(maquina);
    const ficha={nombre:m.nombre,municipio:m.municipio,dueno:m.dueno,foto:JSON.parse(m.fotos)[0],tarifa:m.tarifa,nombreProductor:"Carlos Estupiñán",correo:"productor@agrorenta.test",telefono:"3000000000",municipioProductor:"Soacha"};
    ejecutar("INSERT INTO solicitudes VALUES(?,1,?,?,?,?,?,?,?)",id,maquina,fecha(desde),fecha(hasta),est,JSON.stringify(ficha),fecha(Math.min(desde-3,0)),"ejemplo-"+id);
    const eventos=est==="Finalizada"?["Pendiente","Aceptada","Finalizada"]:est==="Pendiente"?[est]:["Pendiente",est];
    for (const [i,e] of eventos.entries()) ejecutar("INSERT INTO cambios(solicitud,estado,fecha,motivo) VALUES(?,?,?,?)",id,e,fecha(i===2?hasta+1:Math.min(desde-3+i,0))+"T12:00:00Z","Registro de demostración.");
  }
}
transaccion(cargarEjemplos);
const tiposArchivo={".html":"text/html",".css":"text/css",".js":"text/javascript",".webp":"image/webp"};
const publicos=new Set(["index.html","estilos.css","app.js","alquiler.js",...recursos]);
const puerto=Number(process.env.PORT || 5501);
const servidor=createServer(async(req,res)=>{
  res.setHeader("X-Content-Type-Options","nosniff");
  const json=(code,valor)=>{res.writeHead(code,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});res.end(JSON.stringify(valor));};
  try {
    const ruta=new URL(req.url,"http://localhost").pathname.slice(1);
    if (!ruta.startsWith("api/")) {
      const archivo=ruta || "index.html";
      exigir(req.method==="GET" && publicos.has(archivo),"Página no encontrada.",404);
      const bytes=await readFile(new URL(archivo,raiz));
      res.writeHead(200,{"Content-Type":tiposArchivo[archivo.slice(archivo.lastIndexOf("."))]}); res.end(bytes); return;
    }
    const token=/\bagrorenta=([a-f0-9]{64})\b/.exec(req.headers.cookie || "")?.[1] || "";
    const actual=()=>uno("SELECT "+camposUsuario+" FROM usuarios WHERE activo=1 AND id=(SELECT usuario FROM sesiones WHERE token=? AND vence>?)",token,Date.now()) || null;
    if (ruta==="api/estado" && req.method==="GET") return json(200,estado(actual()));
    exigir(req.method==="POST" && req.headers["content-type"]?.startsWith("application/json"),"Petición inválida.",400);
    exigir(!req.headers.origin || req.headers.origin===(origenPublico || "http://"+req.headers.host),"Origen inválido.",403);
    const partes=[]; let bytes=0;
    for await (const parte of req) { bytes+=parte.length; exigir(bytes<=26000000,"Las imágenes exceden el tamaño permitido.",413); partes.push(parte); }
    const datos=JSON.parse(Buffer.concat(partes).toString("utf8"));
    exigir(datos && typeof datos==="object" && !Array.isArray(datos),"Datos inválidos.");
    const respuesta=transaccion(()=>accion(ruta.slice(4),datos,actual(),token,res));
    json(200,respuesta || {ok:true});
  } catch(err) {
    if (err.code==="ENOENT") return json(404,{error:"Archivo no encontrado."});
    json(err.codigo || 400,{error:err.code?.startsWith("ERR_") ? "Revisa los datos enviados." : err.message});
  }
});
servidor.listen(puerto,host,()=>console.log("Abre "+(origenPublico || "http://"+host+":"+puerto)+" para usar AgroRenta."));
