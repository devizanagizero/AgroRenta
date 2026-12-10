// Reglas compartidas por el navegador y el servidor.
export class PeriodoAlquiler {
  static hoy() {
    return new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Bogota" }).format(new Date());
  }

  static fechaValida(valor) {
    if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
    const fecha = new Date(valor + "T00:00:00Z");
    return Number.isFinite(fecha.getTime()) && fecha.toISOString().slice(0, 10) === valor;
  }

  constructor(inicio, fin, validarVigencia = true) {
    if (![inicio, fin].every(PeriodoAlquiler.fechaValida)) throw new Error("Selecciona dos fechas válidas.");
    if (inicio > fin) throw new Error("La fecha final debe ser igual o posterior a la inicial.");
    if (validarVigencia && inicio < PeriodoAlquiler.hoy()) throw new Error("La fecha de inicio ya pasó.");
    this.inicio = inicio;
    this.fin = fin;
  }

  get dias() {
    return (Date.parse(this.fin) - Date.parse(this.inicio)) / 86400000 + 1;
  }

  coincide(reserva) {
    return this.inicio <= reserva.fin && reserva.inicio <= this.fin;
  }

  total(tarifa) {
    return this.dias * tarifa;
  }
}