-- Evita que el servicio gratuito de Render se "duerma": lo visita cada 10 minutos.
-- Cambia la URL si el sitio se publica en otra dirección.
create extension if not exists pg_net;
create extension if not exists pg_cron;
select cron.unschedule('mantener-crm-despierto') where exists (select 1 from cron.job where jobname = 'mantener-crm-despierto');
select cron.schedule('mantener-crm-despierto', '*/10 * * * *',
  $$ select net.http_get('https://crm-inversiones.onrender.com/login') $$);
