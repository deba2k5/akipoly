-- 005_omega_heroes: the hero roster becomes the Omega Assembly (10 heroes with art).
-- Old picks map to the hero with the same power; Forge Sentinel and Arrow Ranger are new.
create temp table hero_map (old text primary key, new text not null) on commit drop;
insert into hero_map values
  ('storm', 'thunder'), ('aegis', 'compass'), ('onyx', 'sun'), ('elastic', 'micro'),
  ('veil', 'viper'), ('bedrock', 'rust'), ('trickster', 'mystic'), ('ferrox', 'axiom');

update public.lobby_players p set hero = m.new from hero_map m where p.hero = m.old;
update public.game_players p set hero = m.new from hero_map m where p.hero = m.old;

-- Boards in jsonb carry the hero id per player (jsonb prints as "key": "value").
do $$
declare r record;
begin
  for r in select old, new from hero_map loop
    update public.games
       set state = replace(state::text, '"hero": "' || r.old || '"', '"hero": "' || r.new || '"')::jsonb
     where state is not null and state::text like '%"hero": "' || r.old || '"%';
  end loop;
end $$;
