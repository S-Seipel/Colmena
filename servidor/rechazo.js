// Un pedido que se contesta con un error entendible.
export class Rechazo extends Error {
  constructor(codigo, mensaje) {
    super(mensaje);
    this.codigo = codigo;
  }
}
