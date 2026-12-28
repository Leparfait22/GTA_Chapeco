# Roadmap — GTA Chapecó 3D

Checklist viva para irmos construindo o jogo pouco a pouco. A cada etapa concluída, marcamos com `[x]`.

---

## Fase 1 — MVP Jogável (Concluído ✅)
- [x] Mapa real do Centro de Chapecó (OpenStreetMap: Av. Getúlio Vargas, Praça Coronel Bertaso, Arena Condá)
- [x] Prédios 3D extrudados com janelas que acendem à noite
- [x] Marcos 3D iniciais: **Monumento O Desbravador**, **Catedral Santo Antônio** e **Arena Condá**
- [x] Carro dirigível com drift, turbo, faróis, lanternas de freio e buzina
- [x] Personagem a pé com entrada/saída de múltiplos carros (`F` / `E`)
- [x] Minimapa real giratório + nome da rua em tempo real + velocímetro
- [x] Ciclo de horário: Dia, Pôr do Sol e Noite (`T`)

---

## Fase 2 — Vida na Cidade (Trânsito & Clima) (Concluído ✅)
- [x] **Trânsito de carros NPC** circulando pelas avenidas principais (Getúlio Vargas, Nereu Ramos, Fernando Machado)
- [x] **Pedestres caminhando** pelas calçadas e na Praça Coronel Bertaso
- [x] **Semáforos e placas de rua** nos principais cruzamentos da Getúlio Vargas
- [x] **Chuva e neblina de Chapecó** (efeito de partículas + neblina densa + faróis acesos)
- [x] **Mais variedade de veículos** (caminhonete, moto, ônibus urbano de Chapecó, viatura da PM-SC)

---

## Fase 3 — Missões, Polícia & Gameplay Estilo GTA (Concluído ✅)
- [x] **Sistema de Polícia (1 a 5 estrelas):** cometer infrações (bater em carros, alta velocidade, etc.) chama viaturas da PM-SC em perseguição
- [x] **Missões temáticas de Chapecó:**
  - [x] *Entrega Expressa:* levar pedido do Centro até a Arena Condá antes do tempo acabar
  - [x] *Corrida na Getúlio:* checkpoints em alta velocidade subindo e descendo a avenida
  - [x] *Fuga da PM:* despistar as viaturas e zerar as estrelas
- [x] **Dinheiro funcional (`R$`)** ganho ao completar missões e manobras/drifts
- [x] **Marcador de GPS (linha no minimapa)** guiando até o próximo objetivo
- [x] **Garagem / customização simples** (trocar cor do carro, melhorar turbo e Pay 'n' Spray)

---

## Fase 4 — Visual, Áudio & Cara de Chapecó (Concluído ✅)
- [x] **Mais pontos icônicos:** Letreiro `EU ♥ CHAPECÓ` (Calçadão), **Terminal Urbano**, **Ecoparque** (lago + ponte) e placar eletrônico na **Arena Condá**
- [x] **Áudio imersivo:** som de motor dinâmico por veículo, derrapagem no drift, sirene de polícia e **Rádio Chapecó** (`Q` — 3 estações sintetizadas)
- [x] **Melhorias visuais 3D:** chama azul de turbo (`SHIFT`), iluminação noturna nos novos marcos e letreiros emissivos
- [x] **Controles para celular (touch)** responsivos para jogar direto no navegador mobile

---

## Upgrade Gráfico — Three.js Turbinado (Concluído ✅)
- [x] **Pós-processamento (`UnrealBloomPass` + `OutputPass`)** com brilho real nos faróis, giroflex, semáforos, turbo e janelas à noite
- [x] **Céu físico (`Sky` shader) + Estrelas + Reflexos PBR (`PMREMGenerator`)** na lataria dos carros
- [x] **Asfalto PBR texturizado** (albedo + bump + roughness) que fica **molhado e reflexivo na chuva** + calçadas texturizadas + **faixas de pedestre**
- [x] **Carregador automático `.GLB` (`GLTFLoader`)** em `public/models/` pronto para receber modelos feitos no Blender
- [x] **Streaming 3D Open-Source de Chapecó inteira (`OpenFreeMap` + `@mapbox/vector-tile` + `pbf`)**: carrega e descarrega quadrantes (24 km × 24 km) ao vivo conforme você dirige — incluindo **Shopping Pátio**, **Efapi / Unochapecó** e **Aeroporto**!

---

## Fase 5 — Redes Sociais & Publicação (Divulgação)
- [x] **Modo Câmera Cinematográfica (`V` / botão `🎬 Cine`)** (esconde o HUD com 1 tecla para gravar Reels/TikTok limpos)
- [ ] **Capa oficial "GTA: CHAPECÓ"** + telas de carregamento (Loading Screens) estilizadas com IA
- [ ] **Publicar online grátis** (GitHub + Vercel / Cloudflare Pages) para compartilhar o link jogável
- [ ] **Vídeo de lançamento (Reels/TikTok):** misturando capa estilo GTA + gameplay real dirigindo na Getúlio Vargas e Arena Condá

