import * as THREE from 'three';
import { GROUND_GLSL, GROUND_UNIFORMS } from './grounding';
import {
  FIXED_KEY_LIGHT_DIR,
  INK_PALETTE,
  TIME_PRESETS,
  TimeOfDay,
  WeatherType,
} from '../style/palette';

export interface MatteMaterialOptions {
  color?: THREE.ColorRepresentation;
  map?: THREE.Texture;
  roughness?: number;
  metalness?: number;
  transparent?: boolean;
  opacity?: number;
  alphaTest?: number;
  side?: THREE.Side;
  emissive?: THREE.ColorRepresentation;
  emissiveMap?: THREE.Texture;
  emissiveIntensity?: number;
}

interface StylizedUniformBank {
  uKeyLightDirWorld: { value: THREE.Vector3 };
  uCoolShadowTint: { value: THREE.Vector3 };
  uGradeTint: { value: THREE.Vector3 };
  uGradeShade: { value: THREE.Vector3 };
  uGradeLift: { value: THREE.Vector3 };
  uGradeContrast: { value: number };
  uGradeSaturation: { value: number };
  uHemiBlend: { value: number };
}

const keyLightDirVec = new THREE.Vector3(
  FIXED_KEY_LIGHT_DIR[0],
  FIXED_KEY_LIGHT_DIR[1],
  FIXED_KEY_LIGHT_DIR[2],
).normalize();

const initialGrade = TIME_PRESETS.day.grade;

const STYLIZED_UNIFORMS: StylizedUniformBank = {
  uKeyLightDirWorld: { value: keyLightDirVec },
  uCoolShadowTint: {
    value: new THREE.Vector3(...initialGrade.coolShadow),
  },
  uGradeTint: {
    value: new THREE.Vector3(...initialGrade.tint),
  },
  uGradeShade: {
    value: new THREE.Vector3(...initialGrade.shade),
  },
  uGradeLift: {
    value: new THREE.Vector3(...initialGrade.lift),
  },
  uGradeContrast: { value: initialGrade.contrast },
  uGradeSaturation: { value: initialGrade.saturation },
  uHemiBlend: { value: initialGrade.hemiBlend },
};

/**
 * Updates the shared whole-page color grade uniforms across all stylized Jiangnan materials.
 */
export function applyStylizedGrade(
  timeOfDay: TimeOfDay,
  weather: WeatherType = 'clear',
): void {
  const g = TIME_PRESETS[timeOfDay].grade;
  const isRain = weather === 'rain';
  const rainTintMul = isRain ? 0.94 : 1.0;

  STYLIZED_UNIFORMS.uCoolShadowTint.value.set(
    g.coolShadow[0],
    g.coolShadow[1],
    g.coolShadow[2],
  );
  STYLIZED_UNIFORMS.uGradeTint.value.set(
    g.tint[0] * rainTintMul,
    g.tint[1] * rainTintMul,
    g.tint[2] * (isRain ? 0.97 : 1.0),
  );
  STYLIZED_UNIFORMS.uGradeShade.value.set(
    g.shade[0],
    g.shade[1],
    g.shade[2] * (isRain ? 1.02 : 1.0),
  );
  STYLIZED_UNIFORMS.uGradeLift.value.set(
    g.lift[0] * (isRain ? 1.08 : 1.0),
    g.lift[1] * (isRain ? 1.08 : 1.0),
    g.lift[2] * (isRain ? 1.1 : 1.0),
  );
  STYLIZED_UNIFORMS.uGradeContrast.value = g.contrast * (isRain ? 0.96 : 1.0);
  STYLIZED_UNIFORMS.uGradeSaturation.value =
    g.saturation * (isRain ? 0.93 : 1.0);
  STYLIZED_UNIFORMS.uHemiBlend.value = g.hemiBlend;
}

const STYLIZED_SHADER_CACHE_KEY = 'jiangnan-stylized-diorama-v3-step11';

const STYLIZED_PARS_GLSL = /* glsl */ `
uniform vec3 uKeyLightDirWorld;
uniform vec3 uCoolShadowTint;
uniform vec3 uGradeTint;
uniform vec3 uGradeShade;
uniform vec3 uGradeLift;
uniform float uGradeContrast;
uniform float uGradeSaturation;
uniform float uHemiBlend;

vec3 evalJiangnanStylizedSurface(
  const in vec3 albedo,
  const in vec3 viewNormal,
  const in float dirShadow
) {
  // Strictly evaluate N · L with both vectors in WORLD SPACE so camera orbit never shifts bands
  vec3 worldN = normalize( inverseTransformDirection( viewNormal, viewMatrix ) );
  float rawNdotL = dot( worldN, uKeyLightDirWorld );

  // Cast shadow transitions the surface into the deepest cool shadow band without PBR double-darkening
  float effectiveNdotL = mix( -0.46, rawNdotL, clamp( dirShadow, 0.0, 1.0 ) );

  // 5-band stepped gouache quantization: 1.00 / 0.90 / 0.79 / 0.71 / 0.66
  float b4 = smoothstep( -0.395, -0.365, effectiveNdotL );
  float b3 = smoothstep(  0.025,  0.055, effectiveNdotL );
  float b2 = smoothstep(  0.405,  0.435, effectiveNdotL );
  float b1 = smoothstep(  0.665,  0.695, effectiveNdotL );

  float stepBand = 0.66
    + 0.05 * b4
    + 0.08 * b3
    + 0.11 * b2
    + 0.10 * b1;

  // Subtle upward/downward sky-ground breath (~0.35 hemisphere feel) while preserving flat bands
  float hemiFactor = 1.0 + ( worldN.y * 0.5 ) * uHemiBlend;

  // 0.0 on brightest sunlit band (1.00) -> 1.0 on deepest shadow band (0.66)
  float shadowFactor = clamp( ( 1.0 - stepBand ) / 0.34, 0.0, 1.0 );

  // Cool blue-violet pigment hue shift in shaded bands (gouache pigment rather than grey plastic)
  vec3 coolShift = mix( vec3( 1.0 ), uCoolShadowTint, shadowFactor );
  vec3 lit = albedo * ( stepBand * hemiFactor ) * coolShift;

  // Whole-page 5-parameter color grade: lit tint, shadow shade, paper floor lift, contrast, saturation
  vec3 periodMul = mix( uGradeTint, uGradeShade, shadowFactor );
  vec3 graded = lit * periodMul;

  graded = graded + uGradeLift * ( vec3( 1.0 ) - clamp( graded, 0.0, 1.0 ) );

  float pivot = 0.34;
  graded = max(
    vec3( 0.0 ),
    pivot * pow( max( graded, vec3( 0.0001 ) ) / pivot, vec3( uGradeContrast ) )
  );

  float luma = dot( graded, vec3( 0.2126, 0.7152, 0.0722 ) );
  graded = max( vec3( 0.0 ), mix( vec3( luma ), graded, uGradeSaturation ) );

  return graded;
}
`;

const STYLIZED_OUTGOING_GLSL = /* glsl */ `
  float jiangnanKeyShadow = 1.0;
  #if defined( USE_SHADOWMAP ) && ( NUM_DIR_LIGHT_SHADOWS > 0 )
    if ( receiveShadow ) {
      DirectionalLightShadow jShadowCfg = directionalLightShadows[ 0 ];
      jiangnanKeyShadow = getShadow(
        directionalShadowMap[ 0 ],
        jShadowCfg.shadowMapSize,
        jShadowCfg.shadowIntensity,
        jShadowCfg.shadowBias,
        jShadowCfg.shadowRadius,
        vDirectionalShadowCoord[ 0 ]
      );
    }
  #endif

  float jiangnanGround = groundingDarkness(vJiangnanWorld, inverseTransformDirection(geometryNormal, viewMatrix).y);
  jiangnanKeyShadow = min(jiangnanKeyShadow, 1.0 - jiangnanGround * 0.8);
  vec3 jiangnanGraded = evalJiangnanStylizedSurface(
    diffuseColor.rgb,
    geometryNormal,
    jiangnanKeyShadow
  );

  jiangnanGraded *= mix(vec3(1.0), vec3(0.79, 0.85, 0.94), jiangnanGround);

  // Subtle warm waterfront point-light spill at dusk/night (view-space normal & light vector)
  vec3 jiangnanWarmSpill = vec3( 0.0 );
  #if ( NUM_POINT_LIGHTS > 0 )
    PointLight jPtLight;
    IncidentLight jPtInc;
    for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {
      jPtLight = pointLights[ i ];
      getPointLightInfo( jPtLight, geometryPosition, jPtInc );
      float jPtNdotL = max( dot( geometryNormal, jPtInc.direction ), 0.0 );
      jiangnanWarmSpill += diffuseColor.rgb * jPtInc.color * ( jPtNdotL * 0.22 );
    }
  #endif

  // Emissive (lattice windows, red eaves lanterns, pagoda & river lanterns) is added AFTER night grade darkening
  vec3 outgoingLight = jiangnanGraded + jiangnanWarmSpill + totalEmissiveRadiance;
`;

/**
 * Original stylized gouache-and-ink diorama material factory:
 * replaces standard PBR diffuse/specular accumulation with 5-band stepped directional lighting,
 * cool blue-violet shadow pigment shift, and whole-page day/dusk/night color grading.
 */
export function createMatteMaterial(
  options: MatteMaterialOptions,
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: options.color ?? '#ffffff',
    map: options.map ?? null,
    roughness: options.roughness ?? 0.94,
    metalness: 0.0,
    transparent: options.transparent ?? false,
    opacity: options.opacity ?? 1.0,
    alphaTest: options.alphaTest ?? 0,
    side: options.side ?? THREE.FrontSide,
    emissive:
      options.emissive !== undefined
        ? new THREE.Color(options.emissive)
        : new THREE.Color(0x000000),
    emissiveMap: options.emissiveMap ?? null,
    emissiveIntensity: options.emissiveIntensity ?? 1.0,
  });

  mat.customProgramCacheKey = (): string => STYLIZED_SHADER_CACHE_KEY;

  mat.onBeforeCompile = (shader): void => {
    Object.assign(shader.uniforms, GROUND_UNIFORMS);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vJiangnanWorld;').replace('#include <project_vertex>', `#include <project_vertex>
      vec4 jWorld = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        jWorld = instanceMatrix * jWorld;
      #endif
      vJiangnanWorld = (modelMatrix * jWorld).xyz;
    `);
    shader.uniforms.uKeyLightDirWorld = STYLIZED_UNIFORMS.uKeyLightDirWorld;
    shader.uniforms.uCoolShadowTint = STYLIZED_UNIFORMS.uCoolShadowTint;
    shader.uniforms.uGradeTint = STYLIZED_UNIFORMS.uGradeTint;
    shader.uniforms.uGradeShade = STYLIZED_UNIFORMS.uGradeShade;
    shader.uniforms.uGradeLift = STYLIZED_UNIFORMS.uGradeLift;
    shader.uniforms.uGradeContrast = STYLIZED_UNIFORMS.uGradeContrast;
    shader.uniforms.uGradeSaturation = STYLIZED_UNIFORMS.uGradeSaturation;
    shader.uniforms.uHemiBlend = STYLIZED_UNIFORMS.uHemiBlend;

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec3 vJiangnanWorld;\n${GROUND_GLSL}\n${STYLIZED_PARS_GLSL}`,
      )
      .replace(
        'vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;',
        STYLIZED_OUTGOING_GLSL,
      );
  };

  return mat;
}

/**
 * Adds restrained Huizhou-ink architectural outline edges to stone/ridge meshes.
 */
export function attachInkEdges(
  mesh: THREE.Mesh,
  thresholdAngle = 24,
  opacity = 0.34,
  color: THREE.ColorRepresentation = INK_PALETTE.huiInk,
): THREE.LineSegments {
  const edges = new THREE.EdgesGeometry(mesh.geometry, thresholdAngle);
  const lineMaterial = new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
  });
  const line = new THREE.LineSegments(edges, lineMaterial);
  line.renderOrder = 2;
  mesh.add(line);
  return line;
}
