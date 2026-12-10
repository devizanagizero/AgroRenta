import { PeriodoAlquiler } from "./alquiler.js";

const main = document.querySelector("main");
const barra = document.querySelector("#barra");
const dialogo = document.querySelector("#dialogo");
const estados = ["Pendiente","Aceptada","Rechazada","Finalizada"];
const dinero = valor => "$" + Number(valor).toLocaleString("es-CO");
const fecha = valor => {
  const esDia = valor.length === 10;
  const formato = { dateStyle: "medium", timeZone: esDia ? "UTC" : "America/Bogota" };
  return new Intl.DateTimeFormat("es-CO", formato).format(new Date(esDia ? valor+"T12:00:00Z" : valor));
};
const codigo = (prefijo,id) => prefijo+"-"+String(id).padStart(prefijo==="AR"?4:3,"0");
const e = texto => String(texto ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const ruta = (pagina,params={}) => "#"+pagina+(Object.keys(params).length?"?"+new URLSearchParams(params):"");
const link = (nombre,url,clase="") => `<a class="${clase}" href="${e(url)}">${e(nombre)}</a>`;
const boton = (nombre,accion,id="",clase="") => `<button type="button" class="${clase}" data-accion="${accion}" data-id="${e(id)}">${e(nombre)}</button>`;
const volver = (nombre,url) => link("← "+nombre,url,"volver");
const titulo = (nombre,descripcion="",accion="") => `<div class="titulo"><div><h1>${e(nombre)}</h1><p class="sub">${e(descripcion)}</p></div>${accion}</div>`;
const opciones = (lista,actual,primera="Selecciona una opción") => `<option value="">${e(primera)}</option>`+lista.map(i=>`<option ${i===actual?"selected":""}>${e(i)}</option>`).join("");
const campo = (nombre,control) => `<label class="campo">${e(nombre)}${control}</label>`;
const entrada = (n,t="text",v="",atributos="required") => `<input name="${n}" type="${t}" value="${e(v)}" ${atributos}>`;
const selector = (n,lista,v="",primera,obligatorio=true) => `<select name="${n}" ${obligatorio?"required":""}>${opciones(lista,v,primera)}</select>`;
const placa = (t) => `<span class="estado ${e(t.toLowerCase())}">${e(t)}</span>`;
const info = t => `<p class="info">${e(t)}</p>`;
const vacio = t => `<p class="vacio">${e(t)}</p>`;
const imagen = (src,descripcion,clase="") => `<img class="${clase}" src="${e(src)}" alt="${e(descripcion)}">`;
const resumen = filas => `<dl class="resumen">${filas.map(([k,v])=>`<div><dt>${e(k)}</dt><dd>${e(v)}</dd></div>`).join("")}</dl>`;
const numeros = filas => `<div class="numeros">${filas.map(([k,v])=>`<div class="numero">${e(k)}<strong>${v}</strong></div>`).join("")}</div>`;
const tabla = (cabeceras,filas) => filas.length ? `<div class="tabla"><table><thead><tr>${cabeceras.map(v=>"<th scope=col>"+e(v)+"</th>").join("")}</tr></thead><tbody>${filas.map(cols=>"<tr>"+cols.map(c=>"<td>"+c+"</td>").join("")+"</tr>").join("")}</tbody></table></div>` : vacio("No hay resultados con estos filtros.");
const equipoFila=(foto,nombre,cod)=>`<div class="linea-equipo">${imagen(foto,"","mini")}<div><b>${e(nombre)}</b><small>${e(cod)}</small></div></div>`;
let datos, pagina, q, fotos=[], peticion=0, temporizador;
function avisar(t) {
  const sitio=document.querySelector("#aviso");
  sitio.textContent=t; clearTimeout(temporizador);
  temporizador=setTimeout(()=>sitio.textContent="",4500);
}
async function api(accion,payload) {
  const respuesta=await fetch("api/"+accion,payload===undefined?{cache:"no-store"}:{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
  if (!respuesta.headers.get("content-type")?.includes("application/json")) throw new Error("Inicia AgroRenta con node servidor.js y abre http://127.0.0.1:5501.");
  const contenido=await respuesta.json();
  if (!respuesta.ok) {
    if (respuesta.status===401 && accion!=="ingreso" && datos?.usuario) {
      const destino = Object.hasOwn(permisos,pagina) ? {volver:rutaActual()} : {};
      avisar("Tu sesión terminó. Inicia sesión para continuar.");
      ir(ruta("ingresar",destino));
    }
    throw new Error(contenido.error || "No se pudo completar la operación.");
  }
  return contenido;
}
function ir(destino) { if (location.hash===destino) cargar(); else location.hash=destino; }
const miPanel = () => ({Productor:"#mis-solicitudes",Propietario:"#panel-propietario",Administrador:"#administracion"}[datos.usuario?.rol] || "#inicio");
const propia = () => datos.maquinas.filter(m=>m.propietario===datos.usuario?.id);
const visibles = () => datos.maquinas.filter(m=>m.habilitada);
function maquina() {
  const m=datos.maquinas.find(m=>m.id===Number(q.get("id")));
  if (!m) throw new Error("Esta publicación ya no está disponible.");
  return m;
}
function solicitud() {
  const s=datos.solicitudes.find(s=>s.id===Number(q.get("id")));
  if (!s) throw new Error("No se encontró la solicitud en tu cuenta.");
  return s;
}
function cabecera() {
  const u=datos.usuario;
  const publica=[["Inicio","inicio"],["Maquinaria","catalogo"]];
  const enlaces=u?.rol==="Propietario"?[["Mi panel","panel-propietario"],["Mis máquinas","mis-maquinas"],["Solicitudes recibidas","recibidas"]]:
    u?.rol==="Administrador"?[["Mi panel","administracion"],["Usuarios","usuarios"],["Publicaciones","publicaciones"]]:[...publica,...(u?[["Mis solicitudes","mis-solicitudes"]]:[["Ingresar","ingresar"]])];
  barra.innerHTML=`<div class="barra"><a class="marca" href="#inicio" aria-label="Inicio de AgroRenta">${imagen("img/marca.webp","AgroRenta · Soacha y Sibaté")}</a><nav aria-label="Navegación principal">${enlaces.map(([n,r])=>`<a href="#${r}" ${r===pagina?'aria-current="page"':""}>${n}</a>`).join("")}${u?`<details><summary>${e(u.nombre.split(" ")[0])}</summary><div class="desplegable">${link("Mi perfil","#perfil")}${boton("Cerrar sesión","salir","","enlace")}</div></details>`:link("Registrarse","#registro","boton")}</nav></div>`;
}
function filtroCatalogo(inicio=false) {
  return `<form class="panel" data-form="buscar"><h2>${inicio?"Encuentra tu próxima herramienta de trabajo":"Ajusta tu búsqueda"}</h2><div class="filtros">
    ${campo("Municipio",selector("municipio",datos.municipios,q.get("municipio"),"Todos",false))}
    ${campo("Tipo de maquinaria",selector("tipo",datos.tipos,q.get("tipo"),"Todos",false))}
    ${campo("Fecha de inicio",entrada("inicio","date",q.get("inicio"),'min="'+PeriodoAlquiler.hoy()+'"'))}
    ${campo("Fecha de finalización",entrada("fin","date",q.get("fin"),'min="'+PeriodoAlquiler.hoy()+'"'))}
    <button>Buscar maquinaria</button></div>${inicio?"":link("Limpiar filtros","#catalogo","limpiar volver separar")}</form>`;
}
// Los destinos de regreso son vistas internas permitidas, con sus filtros originales.
function regresoPermitido(destino, paginas, porDefecto) {
  const nombre = (destino || "").split("?")[0];
  return paginas.includes(nombre) ? destino : porDefecto;
}
function rutaActual() { return location.hash || "#inicio"; }
function continuacion() {
  const permitidas=pagina==="perfil" ? ["#revisar"] : Object.keys(permisos).map(p=>"#"+p);
  return regresoPermitido(q.get("volver"),permitidas,"");
}
function detalleURL(id) {
  const p={id,volver:rutaActual()}; for(const k of ["inicio","fin"]) if (q.get(k)) p[k]=q.get(k);
  return ruta("equipo",p);
}
function tarjeta(m,gestion=false) {
  return `<article class="tarjeta"><a href="${e(detalleURL(m.id))}">${imagen(m.fotos[0],m.nombre)}</a><div class="cuerpo">
    ${gestion?'<div>'+placa(m.habilitada?"Habilitada":"Deshabilitada")+'</div>':""}<h3>${e(m.nombre)}</h3><p class="ubicacion">⌖ ${e(m.municipio)}</p>
    ${pagina==="catalogo"?'<p class="sub">'+e(m.descripcion)+'</p>':""}<div class="pie-tarjeta"><span class="precio">${dinero(m.tarifa)} <small>/ día</small></span>
    ${gestion?link("Editar",ruta("editar",{id:m.id,volver:rutaActual()}),"boton sec"):link("Ver detalle",detalleURL(m.id),"boton")}</div>
    ${gestion?'<div class="acciones">'+boton(m.habilitada?"Deshabilitar":"Habilitar","habilitar",m.id,"sec")+link("Ver publicación",detalleURL(m.id))+'</div>':""}</div></article>`;
}
function inicio() {
  return `<div class="hero"><div><p class="categoria">ALQUILER DE MAQUINARIA AGRÍCOLA</p><h1>La maquinaria que necesitas, <span>cerca de tu campo.</span></h1><p class="muted">Encuentra y solicita maquinaria agrícola en Soacha y Sibaté.</p></div>${imagen("img/portada.webp","Tractor en el campo de Sibaté")}</div>
    ${filtroCatalogo(true)}<div class="entre espacio"><div><h2>Explora maquinaria para tu campo</h2><p class="sub">Consulta los equipos publicados y revisa su disponibilidad por fechas.</p></div>${link("Ver toda la maquinaria","#catalogo","boton sec")}</div>${grilla(visibles().slice(0,3))}`;
}
function grilla(items,gestion=false) {
  return items.length?`<div class="grilla">${items.map(m=>tarjeta(m,gestion)).join("")}</div>`:vacio("No encontramos equipos. Prueba con otro municipio, tipo o periodo.");
}
function catalogo() {
  const periodo=q.get("inicio")||q.get("fin")?new PeriodoAlquiler(q.get("inicio"),q.get("fin")):null;
  const lista=visibles().filter(m=>(!q.get("municipio")||m.municipio===q.get("municipio"))&&(!q.get("tipo")||m.tipo===q.get("tipo"))&&(!periodo||!datos.reservas.some(r=>r.maquina===m.id&&periodo.coincide(r))));
  return volver("Volver al inicio","#inicio")+titulo("Encuentra maquinaria para tu campo","Explora equipos en Soacha y Sibaté y encuentra una opción para tu próxima labor.")+filtroCatalogo()+
    `<div class="entre espacio"><h2>Resultados de búsqueda</h2><span>${lista.length} equipos encontrados</span></div>`+grilla(lista);
}
function datosPersonales(u={}) {
  return `<div class="dos">${campo("Nombre completo",entrada("nombre","text",u.nombre,'required maxlength="90" autocomplete="name"'))}
    ${campo("Correo electrónico",entrada("correo","email",u.correo,'required autocomplete="email" maxlength="180"'))}
    ${campo("Teléfono",entrada("telefono","tel",u.telefono,'required minlength="7" maxlength="22" autocomplete="tel"'))}
    ${campo("Municipio",selector("municipio",datos.municipios,u.municipio,"Selecciona tu municipio"))}</div>`;
}
function acceso(registro=false) {
  const destino = continuacion();
  const alterna = ruta(registro ? "ingresar" : "registro", destino ? {volver:destino} : {});
  const sugerido = registro ? "" : q.get("correo") || "";
  const visual=`<div class="visual" style="background-image:linear-gradient(0deg,#113421e8,transparent 65%),url(img/${registro?"registro":"ingreso"}.webp)"><div><h2>${registro?"Conectamos el campo de Soacha y Sibaté.":"Tu trabajo en el campo, mejor conectado."}</h2><p>${registro?"Encuentra maquinaria o comparte tus equipos con productores de la región.":"Consulta maquinaria y gestiona tus solicitudes en un solo lugar."}</p></div></div>`;
  const f=`<section class="panel form-acceso">${volver("Volver al inicio","#inicio")}${titulo(registro?"Crear cuenta":"Iniciar sesión",registro?"Únete a AgroRenta y conecta con el campo de tu región.":"Ingresa a tu cuenta de AgroRenta.")}
    <form data-form="${registro?"registro":"ingreso"}" class="campos">${registro?`<strong>¿Cómo usarás AgroRenta?</strong><div class="roles">${["Productor","Propietario"].map((r,i)=>`<label class="rol"><input type="radio" name="rol" value="${r}" ${i?"":"checked"}> Soy ${r.toLowerCase()}<small>${i?"Quiero ofrecer mis equipos":"Necesito alquilar maquinaria"}</small></label>`).join("")}</div>${datosPersonales()}`:campo("Correo electrónico",entrada("correo","email",sugerido,"required autocomplete=username"))}
    ${campo("Contraseña",entrada("clave","password","",registro?'required minlength="8" maxlength="128" autocomplete="new-password"':'required maxlength="128" autocomplete="current-password"'))}
    ${registro?campo("Confirmar contraseña",entrada("confirmar","password","","required autocomplete=new-password")):""}
    ${boton("Mostrar contraseña","ver-clave","","enlace")}<button>${registro?"Crear cuenta":"Ingresar"}</button></form><p class="separar">${registro?"¿Ya tienes una cuenta?":"¿Aún no tienes cuenta?"} ${link(registro?"Iniciar sesión":"Crear cuenta",alterna)}</p></section>`;
  return '<div class="autenticacion '+(registro?"registro":"")+'">'+(registro?f+visual:visual+f)+'</div>';
}
function perfil() {
  const u=datos.usuario;
  const destino = continuacion();
  return volver(destino ? "Volver a la solicitud" : "Volver a mi panel", destino || miPanel())+titulo("Mi perfil","Consulta y actualiza tus datos personales.")+
    `<div class="columnas perfil"><section class="panel"><div class="avatar">${e(u.nombre[0])}</div><h2>${e(u.nombre)}</h2>${placa(u.rol)}${resumen([["Municipio",u.municipio],["Correo",u.correo]])}${boton("Cerrar sesión","salir","","sec")}</section>
    <form class="panel campos" data-form="perfil"><h2>Datos personales</h2>${datosPersonales(u)}<p>Tipo de cuenta · ${e(u.rol)}</p><div class="acciones">${destino ? link("Cancelar",destino,"boton sec") : '<button type="reset" class="sec">Cancelar</button>'}<button>Guardar cambios</button></div></form></div>`;
}
function equipo() {
  const m=maquina(), a=q.get("inicio")||"", b=q.get("fin")||"";
  const regreso=regresoPermitido(q.get("volver"),["#inicio","#catalogo","#mis-maquinas","#publicaciones","#gestionar","#solicitud"],"#catalogo");
  const etiquetas={"#inicio":"Volver al inicio","#catalogo":"Volver al catálogo","#mis-maquinas":"Volver a mis máquinas","#publicaciones":"Volver a publicaciones","#gestionar":"Volver a la solicitud","#solicitud":"Volver a la solicitud"};
  const imagenGrande=m.fotos[0]==="img/tractor.webp" && m.fotos[1] ? m.fotos[1] : m.fotos[0];
  return volver(etiquetas[regreso.split("?")[0]],regreso)+titulo(m.nombre,m.municipio+", Cundinamarca")+
    `<div class="columnas"><div><button type="button" class="galeria-principal" data-foto="${e(imagenGrande)}" aria-label="Ampliar fotografía">${imagen(imagenGrande,m.nombre)}</button>
    <div class="miniaturas">${m.fotos.filter(f=>f!==imagenGrande).map((f,i)=>`<button data-foto="${e(f)}" aria-label="Ampliar foto ${i+1}">${imagen(f,m.nombre)}</button>`).join("")}</div><section class="panel separar"><h2>Descripción</h2><p>${e(m.descripcion)}</p>${resumen([["Tipo",m.tipo],["Municipio",m.municipio],["Propietario",m.dueno],...(m.ubicacion?[["Ubicación",m.ubicacion]]:[])])}</section></div>
    <aside class="panel"><p class="precio">${dinero(m.tarifa)} <small>COP / día</small></p><h2 class="espacio">Consulta la disponibilidad</h2><form class="campos" data-form="disponibilidad">
    ${campo("Fecha de inicio",entrada("inicio","date",a,'required min="'+PeriodoAlquiler.hoy()+'"'))}${campo("Fecha de finalización",entrada("fin","date",b,'required min="'+PeriodoAlquiler.hoy()+'"'))}
    <button class="sec">Consultar disponibilidad</button></form><div id="cotizacion"></div><small class="separar">Las fechas se reservan cuando el propietario acepta la solicitud.</small></aside></div>`;
}
function cotizar(inicio,fin) {
  const m=maquina(), periodo=new PeriodoAlquiler(inicio,fin);
  const libre=m.habilitada && !datos.reservas.some(r=>r.maquina===m.id && periodo.coincide(r));
  const siguientePaso=ruta("revisar",{id:m.id,inicio,fin,volver:q.get("volver") || "#catalogo"});
  document.querySelector("#cotizacion").innerHTML=libre?info("Disponible para las fechas seleccionadas")+resumen([["Duración",periodo.dias+" días"],["Total estimado",dinero(periodo.total(m.tarifa))+" COP"]])+
    (!datos.usuario || datos.usuario.rol==="Productor"?link("Continuar con la solicitud",siguientePaso,"boton ancho"):info("Las solicitudes se envían desde una cuenta de productor.")):info("El equipo no está disponible en ese periodo.");
}
function revisar() {
  const m=maquina(), u=datos.usuario, p=new PeriodoAlquiler(q.get("inicio"),q.get("fin"));
  const regreso=ruta("equipo",{id:m.id,inicio:p.inicio,fin:p.fin,volver:q.get("volver") || "#catalogo"});
  if (!m.habilitada || datos.reservas.some(r=>r.maquina===m.id && p.coincide(r))) {
    return volver("Volver al detalle",regreso)+titulo("Revisa tu solicitud de alquiler")+info("Este periodo ya no está disponible.")+link("Elegir otras fechas",regreso,"boton");
  }
  return volver("Volver al detalle",regreso)+titulo("Revisa tu solicitud de alquiler","Confirma el equipo y las fechas antes de enviar la solicitud al propietario.")+
    `<div class="columnas"><section class="panel"><h2>Equipo seleccionado</h2>${equipoFila(m.fotos[0],m.nombre,m.municipio+" · "+m.dueno)}<h3 class="espacio">Fechas de alquiler</h3>${resumen([["Fecha de inicio",fecha(p.inicio)],["Fecha de finalización",fecha(p.fin)]])}${link("Modificar fechas",regreso)}<h3 class="espacio">Solicitante</h3><p>${e(u.nombre)}</p><small>${e(u.correo)} · ${e(u.telefono)}</small>${link("Editar mi perfil",ruta("perfil",{volver:rutaActual()}))}</section>
    <aside class="panel"><h2>Resumen del alquiler</h2>${resumen([["Tarifa por día",dinero(m.tarifa)],["Duración",p.dias+" días"],["Total estimado",dinero(p.total(m.tarifa))+" COP"]])}${info("El propietario revisará tu solicitud. Las fechas se reservan solo cuando la acepta.")}
    <form data-form="solicitud" data-operacion="${crypto.randomUUID()}" data-tarifa="${m.tarifa}"><button class="ancho">Enviar solicitud</button></form></aside></div>`;
}
function listaSolicitudes(lista,dueno) {
  return tabla(["Equipo y solicitud","Periodo de alquiler","Total estimado","Estado","Acciones"],lista.map(s=>{
    const f=s.ficha,p=new PeriodoAlquiler(s.inicio,s.fin,false);
    return [equipoFila(f.foto,f.nombre,codigo("AR",s.id)+" · "+(dueno?f.nombreProductor:f.municipio)),
      e(fecha(s.inicio)+" – "+fecha(s.fin))+"<small>"+p.dias+" días</small>",dinero(p.total(f.tarifa))+"<small>COP</small>",placa(s.estado),
      link(dueno&&s.estado==="Pendiente"?"Gestionar":"Ver detalle",ruta(dueno?"gestionar":"solicitud",{id:s.id,volver:rutaActual()}),"boton sec")];
  }));
}
function bandeja(dueno) {
  const lista=datos.solicitudes, n=t=>lista.filter(s=>s.estado===t).length, estado=q.get("estado");
  return volver(dueno?"Volver a mi panel":"Volver al inicio",dueno?miPanel():"#inicio")+titulo(dueno?"Solicitudes recibidas":"Mis solicitudes",dueno?"Revisa las solicitudes de los productores para tus equipos.":"Consulta el estado y los detalles de tus solicitudes de alquiler.",link(dueno?"Ver mis máquinas":"Buscar maquinaria",dueno?"#mis-maquinas":"#catalogo","boton"))+
    numeros(estados.map(s=>[s+"s",n(s)]))+`<section class="panel"><div class="pestanas">${["Todas",...estados].map(s=>link((s==="Todas"?s:s+"s")+" ("+(s==="Todas"?lista.length:n(s))+")",ruta(pagina,s==="Todas"?{}:{estado:s}),(!estado&&s==="Todas")||estado===s?"elegida":"")).join("")}</div>
    ${listaSolicitudes(estado?lista.filter(s=>s.estado===estado):lista,dueno)}</section>${info("Las solicitudes pendientes no reservan fechas. La reserva se confirma cuando el propietario acepta.")}`;
}
function seguimiento(dueno) {
  const s=solicitud(),f=s.ficha,p=new PeriodoAlquiler(s.inicio,s.fin,false), url=regresoPermitido(q.get("volver"),dueno?["#recibidas","#panel-propietario"]:["#mis-solicitudes"],dueno?"#recibidas":"#mis-solicitudes");
  const m=datos.maquinas.find(m=>m.id===s.maquina);
  const respuesta=s.historial.at(-1)?.motivo || "";
  const tituloEstado={Pendiente:dueno?"Solicitud pendiente de tu respuesta":"Pendiente de aprobación",Aceptada:"Reserva confirmada",Rechazada:"Solicitud rechazada",Finalizada:"Alquiler finalizado"}[s.estado];
  let botones="";
  if (dueno && s.estado==="Pendiente") {
    let motivo="";
    if (!m?.habilitada) motivo="La máquina está deshabilitada.";
    else if (s.inicio<PeriodoAlquiler.hoy()) motivo="La fecha de inicio ya pasó.";
    else if (datos.reservas.some(r=>r.maquina===s.maquina && p.coincide(r))) motivo="Las fechas ya están reservadas.";
    botones=(motivo?info(motivo):boton("Aceptar solicitud","aceptar",s.id))+boton("Rechazar solicitud","rechazar",s.id,"peligro");
  }
  if (dueno && s.estado==="Aceptada") botones=s.fin<PeriodoAlquiler.hoy()?boton("Finalizar alquiler","finalizar",s.id):info("Podrás finalizar el alquiler después de la fecha final.");
  return volver(url.startsWith("#panel-propietario")?"Volver a mi panel":dueno?"Volver a solicitudes recibidas":"Volver a mis solicitudes",url)+titulo(dueno?"Gestionar solicitud":"Detalle de solicitud","Solicitud "+codigo("AR",s.id),placa(s.estado))+
    info(tituloEstado+" · "+respuesta)+`<div class="columnas"><section class="panel"><h2>Equipo solicitado</h2>${equipoFila(f.foto,f.nombre,f.municipio+" · "+f.dueno)}
    ${m?link("Ver publicación del equipo",detalleURL(m.id)):""}${resumen([["Fecha de inicio",fecha(s.inicio)],["Fecha de finalización",fecha(s.fin)],["Duración",p.dias+" días"]])}
    <h3>Datos del solicitante</h3><p>${e(f.nombreProductor)}</p><small>${e(f.correo)} · ${e(f.telefono)}</small><p class="sub">${e(f.municipioProductor)}</p></section>
    <aside class="panel"><h2>${dueno?"Responder solicitud":"Seguimiento de la solicitud"}</h2>${resumen([["Código",codigo("AR",s.id)],["Fecha de envío",fecha(s.creada)],["Tarifa por día",dinero(f.tarifa)],["Total estimado",dinero(p.total(f.tarifa))+" COP"]])}
    <div class="acciones">${botones}</div><h3 class="espacio">Historial</h3><ol class="historial">${s.historial.map(c=>`<li><strong>${e(c.estado)}</strong> · ${fecha(c.fecha)}<small>${e(c.motivo)}</small></li>`).join("")}</ol></aside></div>`;
}
function panelPropietario() {
  const ms=propia(),ss=datos.solicitudes;
  return volver("Volver al inicio","#inicio")+titulo("Panel del propietario",datos.usuario.nombre+" · Gestiona tus equipos y las solicitudes de alquiler.",link("Publicar maquinaria",ruta("publicar",{volver:rutaActual()}),"boton"))+
    numeros([["Máquinas publicadas",ms.length],["Equipos habilitados",ms.filter(m=>m.habilitada).length],["Solicitudes pendientes",ss.filter(s=>s.estado==="Pendiente").length],["Alquileres aceptados",ss.filter(s=>s.estado==="Aceptada").length]])+
    `<div class="columnas"><section class="panel"><div class="entre"><h2>Solicitudes recientes</h2>${link("Ver todas","#recibidas")}</div>${listaSolicitudes(ss.slice(0,3),true)}</section><aside class="panel"><h2>Accesos rápidos</h2><div class="campos">${link("Administrar maquinaria","#mis-maquinas","boton sec")}${link("Crear publicación",ruta("publicar",{volver:rutaActual()}),"boton sec")}${link("Revisar solicitudes","#recibidas","boton sec")}</div></aside></div>`;
}
const normal = v => String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
function filtrosGestion(admin,usuarios=false) {
  const grupos=usuarios?["Activo","Inactivo"]:["Habilitada","Deshabilitada"];
  return `<form class="panel" data-form="filtrar"><div class="filtros">${campo(usuarios?"Buscar usuario":"Buscar equipo",entrada("buscar","search",q.get("buscar"),'placeholder="'+(usuarios?"Nombre o correo electrónico":"Nombre o código")+'"'))}
    ${admin?(usuarios?campo("Rol",selector("rol",["Productor","Propietario","Administrador"],q.get("rol"),"Todos",false)):campo("Municipio",selector("municipio",datos.municipios,q.get("municipio"),"Todos",false))):""}
    ${campo("Estado",selector("estado",grupos,q.get("estado"),"Todos",false))}<button>Filtrar</button>${link("Limpiar filtros","#"+pagina,"limpiar")}</div></form>`;
}
function equiposFiltrados(lista) {
  return lista.filter(m=>normal(m.nombre+" "+m.dueno+" "+codigo("EQ",m.id)).includes(normal(q.get("buscar")))&&(!q.get("municipio")||q.get("municipio")===m.municipio)&&(!q.get("estado")||q.get("estado")===(m.habilitada?"Habilitada":"Deshabilitada")));
}
function misMaquinas() {
  return volver("Volver a mi panel",miPanel())+titulo("Mis máquinas","Administra las publicaciones de maquinaria de "+datos.usuario.nombre+".",link("Publicar maquinaria",ruta("publicar",{volver:rutaActual()}),"boton"))+filtrosGestion(false)+
    '<h2 class="espacio">Tus equipos</h2>'+grilla(equiposFiltrados(propia()),true)+info("Deshabilitar un equipo impide nuevas solicitudes y aceptaciones. Las reservas aceptadas y el historial se conservan.");
}
function retornoMaquinas() { return regresoPermitido(q.get("volver"),["#mis-maquinas","#panel-propietario"],"#mis-maquinas"); }
function editor(editar) {
  const m=editar?maquina():{};
  if (editar && m.propietario!==datos.usuario.id) throw new Error("Solo puedes editar tus propias publicaciones.");
  fotos=editar?[...m.fotos]:[];
  return volver(retornoMaquinas()==="#panel-propietario"?"Volver a mi panel":"Volver a mis máquinas",retornoMaquinas())+titulo(editar?"Editar maquinaria":"Publicar maquinaria",editar?"Actualiza la información de "+m.nombre+".":"Completa la información de tu equipo para que los productores puedan encontrarlo.")+
    `<form data-form="maquina"><div class="columnas"><section class="panel campos"><h2>Información del equipo</h2>
    <div class="dos">${campo("Nombre del equipo *",entrada("nombre","text",m.nombre,'required maxlength="90"'))}${campo("Tipo de maquinaria *",selector("tipo",datos.tipos,m.tipo))}${campo("Municipio *",selector("municipio",datos.municipios,m.municipio))}
    ${campo("Tarifa por día (COP) *",entrada("tarifa","number",m.tarifa,'required min="1" max="1000000000" step="1"'))}</div>
    ${campo("Ubicación de referencia",entrada("ubicacion","text",m.ubicacion,'maxlength="160" placeholder="Ej.: vereda San Miguel"'))}
    ${campo("Descripción del equipo *",`<textarea name="descripcion" maxlength="1800" required>${e(m.descripcion)}</textarea>`)}<small>* Campos obligatorios</small></section>
    <section class="panel"><h2>Fotografías del equipo *</h2><p>La primera imagen será la principal.</p><label class="campo separar">Seleccionar imágenes<input type="file" id="archivos" accept="image/png,image/jpeg" multiple></label><small>Hasta 6 fotografías JPG o PNG, de 3 MB cada una.</small><div id="fotos" class="miniaturas"></div>
    ${info(editar?"Los cambios de tarifa se aplicarán a las nuevas solicitudes.":"El equipo se publicará como habilitado.")}</section></div>
    <div class="acciones">${link("Cancelar",retornoMaquinas(),"boton sec")}<button>${editar?"Guardar cambios":"Publicar maquinaria"}</button>${editar?boton("Eliminar publicación","retirar",m.id,"peligro"):""}</div></form>`;
}
function miniFotos() {
  document.querySelector("#fotos").innerHTML=fotos.map((f,i)=>`<div>${imagen(f,"Fotografía "+(i+1))}<button type="button" data-accion="quitar-foto" data-id="${i}" class="enlace" aria-label="Quitar foto ${i+1}">Quitar</button></div>`).join("");
}
function panelAdmin() {
  const us=datos.usuarios,ms=datos.maquinas;
  return volver("Ver sitio público","#inicio")+titulo("Panel del administrador","Supervisa las cuentas y las publicaciones de AgroRenta.",placa("Administrador"))+
    numeros([["Usuarios registrados",us.length],["Usuarios activos",us.filter(u=>u.activo).length],["Equipos publicados",ms.length],["Equipos habilitados",ms.filter(m=>m.habilitada).length]])+
    `<div class="dos"><section class="panel"><h2>Administrar usuarios</h2><p>Consulta cuentas y gestiona su estado de acceso.</p><div class="separar">${link("Administrar usuarios","#usuarios","boton")}</div></section><section class="panel"><h2>Administrar publicaciones</h2><p>Gestiona la visibilidad de los equipos en el catálogo.</p><div class="separar">${link("Administrar publicaciones","#publicaciones","boton")}</div></section></div>
    <section class="panel separar"><h2>Resumen de la plataforma</h2>${resumen([["Productores",us.filter(u=>u.rol==="Productor").length],["Propietarios",us.filter(u=>u.rol==="Propietario").length],["Zona de operación","Soacha y Sibaté, Cundinamarca"]])}</section>`;
}
function administracion(usuarios) {
  const lista=usuarios?datos.usuarios.filter(u=>normal(u.nombre+" "+u.correo).includes(normal(q.get("buscar")))&&(!q.get("rol")||q.get("rol")===u.rol)&&(!q.get("estado")||q.get("estado")===(u.activo?"Activo":"Inactivo"))):equiposFiltrados(datos.maquinas);
  const filas=usuarios?lista.map(u=>["<b>"+e(u.nombre)+"</b><small>"+e(u.correo)+"</small>",e(u.rol),e(u.municipio),placa(u.activo?"Activo":"Inactivo"),u.id===datos.usuario.id?"Tu cuenta":boton(u.activo?"Desactivar":"Activar","cuenta",u.id,"sec")]):
    lista.map(m=>[equipoFila(m.fotos[0],m.nombre,codigo("EQ",m.id)),e(m.dueno),e(m.municipio),dinero(m.tarifa),placa(m.habilitada?"Habilitada":"Deshabilitada"),'<div class="acciones">'+link("Ver publicación",detalleURL(m.id))+boton(m.habilitada?"Deshabilitar":"Habilitar","habilitar",m.id,"sec")+"</div>"]);
  return volver("Volver a mi panel","#administracion")+titulo(usuarios?"Administrar usuarios":"Administrar publicaciones",usuarios?"Consulta las cuentas registradas y gestiona su estado de acceso.":"Consulta las publicaciones de maquinaria y gestiona su visibilidad en el catálogo.")+filtrosGestion(true,usuarios)+
    '<section class="panel separar"><div class="entre"><h2>'+(usuarios?"Usuarios registrados":"Publicaciones registradas")+"</h2><span>"+lista.length+" resultados</span></div>"+tabla(usuarios?["Usuario","Rol","Municipio","Estado","Acciones"]:["Equipo","Propietario","Municipio","Tarifa por día","Estado","Acciones"],filas)+"</section>";
}
const vistas={
  inicio, ingresar:()=>acceso(false), registro:()=>acceso(true), perfil, catalogo, equipo, revisar,
  "mis-solicitudes":()=>bandeja(false), solicitud:()=>seguimiento(false), "panel-propietario":panelPropietario,
  "mis-maquinas":misMaquinas, publicar:()=>editor(false), editar:()=>editor(true), recibidas:()=>bandeja(true),
  gestionar:()=>seguimiento(true), administracion:panelAdmin, usuarios:()=>administracion(true), publicaciones:()=>administracion(false)
};
const permisos={
  perfil:["Productor","Propietario","Administrador"],revisar:["Productor"],"mis-solicitudes":["Productor"],solicitud:["Productor"],
  "panel-propietario":["Propietario"],"mis-maquinas":["Propietario"],publicar:["Propietario"],editar:["Propietario"],recibidas:["Propietario"],gestionar:["Propietario"],
  administracion:["Administrador"],usuarios:["Administrador"],publicaciones:["Administrador"]
};
async function cargar() {
  const turno=++peticion;
  try {
    const estado=await api("estado");
    if (turno!==peticion) return;
    datos=estado;
    const [nombre,parametros]=location.hash.slice(1).split("?");
    pagina=nombre||"inicio"; q=new URLSearchParams(parametros);
    if (!Object.hasOwn(vistas,pagina)) { ir("#inicio"); return; }
    if (permisos[pagina] && !datos.usuario) { ir(ruta("ingresar",{volver:rutaActual()})); return; }
    if (datos.usuario && ["ingresar","registro"].includes(pagina)) { ir(miPanel()); return; }
    if (permisos[pagina] && !permisos[pagina].includes(datos.usuario.rol)) { avisar("Este recorrido corresponde a otro rol."); ir(miPanel()); return; }
    if (dialogo.open) dialogo.close();
    cabecera(); main.innerHTML=vistas[pagina]();
    if (pagina==="publicar" || pagina==="editar") miniFotos();
    if (pagina==="equipo" && q.get("inicio") && q.get("fin")) {
      try { cotizar(q.get("inicio"),q.get("fin")); }
      catch(err) { mostrarError(main.querySelector("form"),err); }
    }
    document.title=(main.querySelector("h1")?.textContent || "Inicio")+" | AgroRenta";
    main.focus({preventScroll:true}); window.scrollTo(0,0);
  } catch(err) {
    if (turno!==peticion) return;
    main.innerHTML='<section class="panel"><h1>AgroRenta</h1><p class="error">'+e(err.message)+'</p>'+link("Volver al inicio","#inicio")+'</section>';
  }
}
function mostrarError(f,err) {
  let aviso=f.querySelector(".error");
  if (!aviso) { aviso=document.createElement("p"); aviso.className="error"; aviso.setAttribute("role","alert"); f.prepend(aviso); }
  aviso.textContent=err.message; aviso.scrollIntoView({block:"nearest"});
}
function confirmar(titulo,mensaje) {
  dialogo.innerHTML='<h2>'+e(titulo)+'</h2><p>'+e(mensaje)+'</p><form method="dialog" class="acciones"><button class="sec" value="cancelar" autofocus>Cancelar</button><button value="confirmar">Confirmar</button></form>';
  dialogo.returnValue=""; dialogo.showModal();
  return new Promise(resolve=>dialogo.addEventListener("close",()=>resolve(dialogo.returnValue==="confirmar"),{once:true}));
}
document.addEventListener("submit",async event=>{
  const f=event.target;
  if (!f.dataset.form) return;
  event.preventDefault();
  if (f.dataset.enviando) return;
  f.dataset.enviando="1"; const b=event.submitter; if (b) b.disabled=true;
  f.querySelector(".error")?.remove();
  const d=Object.fromEntries(new FormData(f)), tipo=f.dataset.form;
  try {
    switch(tipo) {
      case "buscar":
        if (d.inicio || d.fin) new PeriodoAlquiler(d.inicio,d.fin);
        ir(ruta("catalogo",Object.fromEntries(Object.entries(d).filter(([,v])=>v)))); break;
      case "filtrar": ir(ruta(pagina,Object.fromEntries(Object.entries(d).filter(([,v])=>v)))); break;
      case "disponibilidad": {
        const estado=await api("estado"); if (!f.isConnected || d.inicio!==f.elements.inicio.value || d.fin!==f.elements.fin.value) break;
        datos=estado; cotizar(d.inicio,d.fin); break;
      }
      case "registro": {
        const destino=continuacion();
        await api("registro",d);
        avisar("Cuenta creada. Inicia sesión para continuar.");
        ir(ruta("ingresar",{correo:d.correo,...(destino?{volver:destino}:{})}));
        break;
      }
      case "ingreso": {
        const destino=continuacion();
        await api("ingreso",d); datos=await api("estado");
        const rolDestino=permisos[destino.slice(1).split("?")[0]];
        ir(rolDestino?.includes(datos.usuario?.rol) ? destino : miPanel());
        break;
      }
      case "perfil": {
        const destino=continuacion();
        await api("perfil",d); avisar("Perfil actualizado.");
        if (destino) ir(destino); else await cargar();
        break;
      }
      case "solicitud": {
        const {id}=await api("solicitar",{id:maquina().id,inicio:q.get("inicio"),fin:q.get("fin"),operacion:f.dataset.operacion,tarifa:Number(f.dataset.tarifa)});
        location.replace(ruta("solicitud",{id})); avisar("Solicitud "+codigo("AR",id)+" enviada."); break;
      }
      case "maquina":
        if (!fotos.length) throw new Error("Agrega al menos una fotografía.");
        await api("maquina",{...d,tarifa:Number(d.tarifa),fotos,id:pagina==="editar"?maquina().id:undefined});
        ir(pagina==="publicar" ? "#mis-maquinas" : retornoMaquinas()); avisar("Publicación guardada."); break;
    }
  } catch(err) { mostrarError(f,err); }
  finally { delete f.dataset.enviando; if (b) b.disabled=false; }
});
document.addEventListener("input",event=>{
  if (event.target.closest('[data-form="disponibilidad"]')) document.querySelector("#cotizacion").replaceChildren();
});
document.addEventListener("change",async event=>{
  if (event.target.id!=="archivos") return;
  const input=event.target,files=[...input.files],f=input.closest("form");
  const guardar=f.querySelector('button:not([type])');
  try {
    input.disabled=true;guardar.disabled=true;
    if (files.length+fotos.length>6 || files.some(v=>!["image/png","image/jpeg"].includes(v.type)||v.size>3*1024*1024)) throw new Error("Usa hasta 6 fotos JPG o PNG de máximo 3 MB cada una.");
    const nuevas=await Promise.all(files.map(file=>new Promise((ok,fallo)=>{ const reader=new FileReader(); reader.onload=()=>ok(reader.result);reader.onerror=()=>fallo(new Error("No se pudo leer la imagen.")); reader.readAsDataURL(file); })));
    if (f.isConnected) { fotos.push(...nuevas); miniFotos(); }
  } catch(err) { mostrarError(f,err); }
  finally { input.value="";input.disabled=false;guardar.disabled=false; }
});
document.addEventListener("click",async event=>{
  if (event.target.closest(".saltar")) { event.preventDefault();main.focus();return; }
  const limpiar=event.target.closest("a.limpiar");
  if (limpiar && limpiar.hash===location.hash) {
    event.preventDefault(); await cargar(); return;
  }
  const foto=event.target.closest("[data-foto]");
  if (foto) { dialogo.innerHTML=imagen(foto.dataset.foto,maquina().nombre)+'<form method="dialog"><button autofocus>Cerrar imagen</button></form>';dialogo.showModal();return; }
  const b=event.target.closest("[data-accion]"); if (!b) return;
  const accion=b.dataset.accion,id=Number(b.dataset.id);
  if (accion==="ver-clave") {
    const campos=b.form.querySelectorAll('[name="clave"],[name="confirmar"]');
    const mostrar=campos[0].type==="password";
    for (const campo of campos) campo.type=mostrar?"text":"password";
    b.textContent=mostrar?"Ocultar contraseña":"Mostrar contraseña";
    b.setAttribute("aria-pressed",String(mostrar)); return;
  }
  if (accion==="quitar-foto") { fotos.splice(id,1);miniFotos();return; }
  b.disabled=true;
  try {
    if (accion==="salir") { await api("salir",{});ir("#inicio");return; }
    if (["aceptar","rechazar","finalizar"].includes(accion)) {
      const estado={aceptar:"Aceptada",rechazar:"Rechazada",finalizar:"Finalizada"}[accion];
      const mensaje=accion==="aceptar"?"Se reservarán las fechas y se rechazarán las solicitudes pendientes que se superpongan.":"Se actualizará el estado y se conservará el historial.";
      if (!await confirmar(b.textContent+" · "+codigo("AR",id),mensaje)) return;
      await api("decidir",{id,estado});
    } else if (accion==="cuenta") {
      const u=datos.usuarios.find(u=>u.id===id);
      if (!await confirmar(b.textContent+" cuenta",u.nombre+" · "+u.correo)) return;
      await api("cuenta",{id,activo:!u.activo});
    } else {
      const m=datos.maquinas.find(m=>m.id===id);
      if (!await confirmar(b.textContent+" · "+m.nombre,accion==="retirar"?"Se retirará del catálogo y se conservará el historial de solicitudes.":"Los alquileres ya aceptados conservarán sus fechas.")) return;
      if (accion==="retirar") { await api("retirar",{id});ir(retornoMaquinas());return; }
      await api("habilitar",{id,habilitada:!m.habilitada});
    }
    avisar("Cambio guardado.");await cargar();
  } catch(err) { avisar(err.message); }
  finally { b.disabled=false; }
});
window.addEventListener("hashchange",cargar);
cargar();