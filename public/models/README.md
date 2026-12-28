# Modelos 3D Personalizados (`.glb`) — GTA Chapecó

Você pode substituir qualquer marco de Chapecó ou veículo procedural por modelos 3D feitos no **Blender** (ou baixados grátis do **Kenney Car Kit** / **Sketchfab CC0**) apenas salvando o arquivo `.glb` nesta pasta (`public/models/`) com um dos nomes abaixo!

O jogo detecta automaticamente o arquivo `.glb`, ajusta o tamanho, ativa sombras PBR e substitui o modelo padrão.

## Nomes suportados automaticamente

### Marcos de Chapecó
- `desbravador.glb` — Substitui a estátua do **Monumento O Desbravador** (escala automática: ~14 m de altura)
- `catedral.glb` — Substitui a **Catedral Santo Antônio** (escala automática: ~42 m de altura)
- `arena-conda.glb` — Substitui a **Arena Condá** (escala automática: ~22 m de altura)

### Veículos
- `car-sports.glb` — Substitui o visual do carro **Esportivo**
- `car-pickup.glb` — Substitui a **Caminhonete 4x4**
- `car-moto.glb` — Substitui a **Moto Esportiva**
- `car-bus.glb` — Substitui o **Ônibus Urbano de Chapecó**
- `car-police.glb` — Substitui a **Viatura PM-SC**

## Dicas ao exportar do Blender
1. Selecione o objeto e aplique transformações (`Ctrl + A` → *All Transforms*).
2. Deixe a frente do veículo apontando para **`-Z`** (ou ajuste no Blender antes de exportar).
3. Exporte em **File → Export → glTF 2.0 (.glb)** com *Apply Modifiers* marcado.

