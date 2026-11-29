-- Reglas de copia por región (editables desde Administración)
insert into cc_rules (region, descripcion, cc) values
 ('america_norte', 'Representaciones en EUA y Canadá', array['Sub. para América del Norte <ssan@sre.gob.mx>']),
 ('europa', 'Europa', array['Sub. de Relaciones Exteriores <ssre@sre.gob.mx>', 'DG para Europa <dgeuropa@sre.gob.mx>']),
 ('asia_pacifico', 'Asia-Pacífico', array['Sub. de Relaciones Exteriores <ssre@sre.gob.mx>', 'DG Asia-Pacífico <dgapacifico@sre.gob.mx>']),
 ('africa_medio_oriente', 'África, Asia Central y Medio Oriente', array['Sub. de Relaciones Exteriores <ssre@sre.gob.mx>', 'Dirección General para África, Asia Central y Medio Oriente <dgaapmoriente@sre.gob.mx>']),
 ('america_latina', 'América Latina y el Caribe', array['Sub. para América Latina y el Caribe <sbalcaribe@sre.gob.mx>', 'Dirección General para Centroamérica y el Caribe <dgccaribe@sre.gob.mx>'])
on conflict (region) do nothing;

insert into catalog_values (catalogo, valor, orden)
select 'sector', v, ord from unnest(array[
 'Aeroespacial','Agronegocios','Automotriz y electromovilidad','Bienes de consumo','Centros de datos',
 'Dispositivos médicos','Economía circular','Electrónica','Energía','Energías limpias','Farmacéutico',
 'Financiero','Infraestructura','Logística','Metales básicos','Metalurgia','Minería','Multisectorial',
 'Papel','Plásticos','Químico y petroquímico','Semiconductores','Servicios y software','Textiles y calzado',
 'Turismo','Vidrio','Otro']) with ordinality as t(v, ord)
on conflict do nothing;

insert into catalog_values (catalogo, valor, orden)
select 'tipo_inversionista', v, ord from unnest(array['Empresa','Fondo de inversiones','Banco','Asociación','Inversionista individual','Otro']) with ordinality as t(v, ord)
on conflict do nothing;

insert into catalog_values (catalogo, valor, orden)
select 'tipo_inversion', v, ord from unnest(array['Nueva inversión','Expansión','Joint venture','Adquisición','Otro']) with ordinality as t(v, ord)
on conflict do nothing;

insert into catalog_values (catalogo, valor, orden)
select 'motivo_cierre', v, ord from unnest(array[
 'Sin respuesta de la RME o la empresa','No es una inversión productiva','Proyecto inviable',
 'La empresa eligió otro país','Cambio de presupuesto o estrategia de la empresa','Duplicado','Otro']) with ordinality as t(v, ord)
on conflict do nothing;

insert into resources (nombre, descripcion, contacto, etiquetas) values
 ('Formulario de requerimientos AMPIP', 'Servicio gratuito de la AMPIP que en 24 horas hábiles vincula proyectos con espacios industriales a la medida.', 'Laura Frías, coordinadora de Promoción de Parques Industriales — lfrias@ampip.org.mx', array['ubicación','parques industriales']),
 ('Contacto FEMIA', 'Federación Mexicana de la Industria Aeroespacial.', 'Mónica Vega Ocaranza, directora de Promoción — mvega@femia.com.mx', array['aeroespacial','contactos']),
 ('Formulario PIPE (Reporte de Indicadores v2)', 'Formato para que las RMEs registren el interés en el Plan Integral de Promoción Económica.', null, array['PIPE']),
 ('Gateway MX', 'Portal con perfiles estatales, incentivos y proyectos de inversión.', null, array['información estatal']);
