# /strategy

The public strategy page: the Lebob Scout strategy app (Lebob-Robotics/Lebob-Scout, `npm run build:public`) with a
copy of our Foundry data in `data/`, every scout's name blanked (`scripts/export-public.mjs`). Foundry blocks GitHub's
runners, so this folder is built and committed from a machine Foundry accepts. To refresh it, from Lebob-Scout/scout-app
with the token loaded:

    npm run build:public && node scripts/export-public.mjs dist-public
    rm -rf ../../Lebob-Website/strategy && cp -r dist-public ../../Lebob-Website/strategy

then commit and push here.

The Partners tab is locked with the team password and reads `/alliances/data.enc.json`, which lives outside this
folder so the steps above leave it alone. To refresh it, from scoutingAIP with the Foundry token:

    python3 -m tools.alliances_data AUCMP > /tmp/alliances.json
    ALLIANCES_PASSWORD='…' node tools/alliances_encrypt.mjs /tmp/alliances.json ../../Lebob-Website/alliances/data.enc.json
