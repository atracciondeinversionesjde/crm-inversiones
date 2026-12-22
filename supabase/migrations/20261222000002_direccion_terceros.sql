-- Comunicaciones entre terceros (la JDE no es destinataria directa): SEDECO ↔ empresa,
-- dependencia ↔ RME, etc. Cuentan como movimiento, pero no cambian a quién le toca.
-- (Va en su propio archivo: un valor nuevo de enum no se puede usar en la misma transacción.)
alter type direccion_notice add value if not exists 'terceros' before 'interno';
