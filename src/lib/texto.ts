export const normalizar = (s: string): string =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/** «4», «4 y 5», «4, 5 y 6» */
export const enumerar = (l: string[]): string => (l.length > 1 ? `${l.slice(0, -1).join(', ')} y ${l.at(-1)}` : l.join(''))

/** plural(1,'noche') → «1 noche»; plural(3,'noche') → «3 noches» */
export const plural = (n: number, uno: string, varios = `${uno}s`): string => `${n} ${n === 1 ? uno : varios}`

/** La primera letra en mayúscula y el resto como está: «pintura» → «Pintura». Si empieza con un número, no cambia nada. */
export const conMayuscula = (t: string): string =>
  t.replace(/^([\s¿¡"'«(]*)(\p{Ll})/u, (todo: string, antes: string, letra: string) => {
    const grande = letra.toLocaleUpperCase('es')
    return grande.length === letra.length ? antes + grande : todo
  })
