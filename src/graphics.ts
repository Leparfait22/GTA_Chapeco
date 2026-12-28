import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { TimeOfDay, WeatherType } from './types';

export class GraphicsPipeline {
  public readonly composer: EffectComposer;
  public readonly bloomPass: UnrealBloomPass;
  public readonly sky: Sky;
  public readonly stars: THREE.Points;
  public bloomEnabled = true;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly pmrem: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private readonly sunVec = new THREE.Vector3();

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileEquirectangularShader();

    // Physical Sky Dome
    this.sky = new Sky();
    this.sky.scale.setScalar(1800);
    scene.add(this.sky);

    // Night starfield
    const starCount = 900;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(0.15 + Math.random() * 0.85);
      const r = 1100;
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({
      color: '#e0f2fe',
      size: 2.8,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.85,
      fog: false,
    });
    this.stars = new THREE.Points(starGeo, starMat);
    this.stars.visible = false;
    scene.add(this.stars);

    // Post-processing Composer (Render -> UnrealBloom -> ToneMapping Output)
    this.composer = new EffectComposer(renderer);
    const renderPass = new RenderPass(scene, camera);
    this.composer.addPass(renderPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.42, // strength
      0.55, // radius
      0.88 // threshold (only emissive lights/headlights/neon bloom!)
    );
    this.composer.addPass(this.bloomPass);

    const outputPass = new OutputPass();
    this.composer.addPass(outputPass);
  }

  public updateAtmosphere(tod: TimeOfDay, weather: WeatherType): void {
    const uniforms = this.sky.material.uniforms;
    const isRain = weather === 'rain';

    let elevation = 42;
    let azimuth = 145;

    if (tod === 'day') {
      elevation = isRain ? 18 : 42;
      azimuth = 145;
      uniforms['turbidity'].value = isRain ? 12 : 3.2;
      uniforms['rayleigh'].value = isRain ? 0.8 : 1.4;
      uniforms['mieCoefficient'].value = isRain ? 0.015 : 0.004;
      uniforms['mieDirectionalG'].value = 0.8;
      this.stars.visible = false;
      this.bloomPass.strength = isRain ? 0.45 : 0.25;
      this.bloomPass.threshold = isRain ? 0.82 : 0.96;
      this.renderer.toneMappingExposure = isRain ? 0.92 : 1.05;
    } else if (tod === 'sunset') {
      elevation = 3.2;
      azimuth = -115;
      uniforms['turbidity'].value = 9.5;
      uniforms['rayleigh'].value = 3.1;
      uniforms['mieCoefficient'].value = 0.008;
      uniforms['mieDirectionalG'].value = 0.86;
      this.stars.visible = false;
      this.bloomPass.strength = 0.52;
      this.bloomPass.threshold = 0.82;
      this.renderer.toneMappingExposure = 0.96;
    } else {
      elevation = -6;
      azimuth = -115;
      uniforms['turbidity'].value = 2;
      uniforms['rayleigh'].value = 0.25;
      uniforms['mieCoefficient'].value = 0.002;
      uniforms['mieDirectionalG'].value = 0.7;
      this.stars.visible = !isRain;
      this.bloomPass.strength = 0.75;
      this.bloomPass.threshold = 0.72;
      this.renderer.toneMappingExposure = 1.08;
    }

    const phi = THREE.MathUtils.degToRad(90 - elevation);
    const theta = THREE.MathUtils.degToRad(azimuth);
    this.sunVec.setFromSphericalCoords(1, phi, theta);
    uniforms['sunPosition'].value.copy(this.sunVec);

    // Bake sky into a PBR environment map so cars & wet asphalt reflect real sky colors!
    const envScene = new THREE.Scene();
    const skyClone = new Sky();
    skyClone.scale.setScalar(100);
    skyClone.material.uniforms['turbidity'].value = uniforms['turbidity'].value;
    skyClone.material.uniforms['rayleigh'].value = uniforms['rayleigh'].value;
    skyClone.material.uniforms['mieCoefficient'].value = uniforms['mieCoefficient'].value;
    skyClone.material.uniforms['mieDirectionalG'].value = uniforms['mieDirectionalG'].value;
    skyClone.material.uniforms['sunPosition'].value.copy(this.sunVec);
    envScene.add(skyClone);

    if (this.envRT) this.envRT.dispose();
    this.envRT = this.pmrem.fromScene(envScene, 0.04);
    this.scene.environment = this.envRT.texture;
    skyClone.geometry.dispose();
    skyClone.material.dispose();
  }

  public resize(width: number, height: number): void {
    this.composer.setSize(width, height);
    this.bloomPass.setSize(width, height);
  }

  public render(): void {
    if (this.bloomEnabled) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }
}

