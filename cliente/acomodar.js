// Dónde va cada nota en el grafo: las conectadas se atraen, todas se repelen.
export function acomodar(cantidad, pares, pasos = cantidad > 400 ? 120 : 300) {
  const K = 70;
  // Arrancan en espiral: el resultado es siempre el mismo para las mismas notas.
  const p = Array.from({ length: cantidad }, (_, i) => {
    const r = 30 * Math.sqrt(i + 1);
    return { x: r * Math.cos(i * 2.39996), y: r * Math.sin(i * 2.39996), dx: 0, dy: 0 };
  });

  for (let paso = 0; paso < pasos; paso++) {
    const calor = K * (1 - paso / pasos);
    for (const a of p) { a.dx = -a.x * 0.06; a.dy = -a.y * 0.06; }
    for (let i = 0; i < cantidad; i++) {
      for (let j = i + 1; j < cantidad; j++) {
        const x = p[i].x - p[j].x || 0.1;
        const y = p[i].y - p[j].y || 0.1;
        const fuerza = (K * K) / (x * x + y * y);
        p[i].dx += x * fuerza; p[i].dy += y * fuerza;
        p[j].dx -= x * fuerza; p[j].dy -= y * fuerza;
      }
    }
    for (const [i, j] of pares) {
      const x = p[i].x - p[j].x;
      const y = p[i].y - p[j].y;
      const fuerza = Math.hypot(x, y) / K;
      p[i].dx -= x * fuerza; p[i].dy -= y * fuerza;
      p[j].dx += x * fuerza; p[j].dy += y * fuerza;
    }
    for (const a of p) {
      const largo = Math.hypot(a.dx, a.dy) || 1;
      const tramo = Math.min(largo, calor) / largo;
      a.x += a.dx * tramo;
      a.y += a.dy * tramo;
    }
  }
  return p.map(({ x, y }) => ({ x, y }));
}
