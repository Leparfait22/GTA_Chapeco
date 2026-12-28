# GTA Chapecó 3D 🚗🌲

Mini-jogo 3D estilo GTA rodando no navegador, construído sobre o **mapa real do Centro de Chapecó (SC)** via OpenStreetMap.

## Estrutura do Projeto

```text
gta-chapeco/
├── index.html                  # Tela inicial, HUD e canvas do jogo
├── package.json                # Dependências e scripts (dev / build)
├── ROADMAP.md                  # Lista viva de features para construir passo a passo
├── public/
│   └── data/
│       └── chapeco-center.json # Mapa real do Centro de Chapecó (535 ruas, 1554 prédios, 28 praças)
├── scripts/
│   └── fetch-chapeco-osm.mjs   # Script para atualizar ou expandir o mapa via OpenStreetMap
└── src/
    ├── main.ts                 # Cena Three.js, iluminação Dia/Pôr do Sol/Noite e loop principal
    ├── cityBuilder.ts          # Geração 3D de ruas, prédios, praças e marcos de Chapecó
    ├── textures.ts             # Texturas procedurais (fachadas, janelas iluminadas, gramado)
    ├── vehicle.ts              # Carros dirigíveis, drift, turbo, faróis e colisões
    ├── player.ts               # Personagem a pé (entrar/sair do carro, correr, pular)
    ├── hud.ts                  # Minimapa real giratório, velocímetro e nome da rua atual
    ├── types.ts                # Tipos TypeScript do mapa e colisões
    └── style.css               # Estilos do HUD e tela inicial
```

## Como rodar

```bash
npm install
npm run dev
```

Depois abra `http://localhost:5173/` no navegador.

