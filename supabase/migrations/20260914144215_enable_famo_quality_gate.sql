-- Apply only after the compatible frontend assets are verified on Production.
-- Rollback: update famo_private.quality_gate_config set enabled=false where singleton;
begin;
set local lock_timeout='3s';
update famo_private.quality_gate_config set enabled=true where singleton;
commit;
