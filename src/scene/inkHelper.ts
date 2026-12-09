import * as THREE from 'three';
import { GROUND_GLSL, GROUND_UNIFORMS } from './grounding';
import {
  composeSeasonalGrade,
  FIXED_KEY_LIGHT_DIR,
  INK_PALETTE,
  Season,
  SEASON_PRESETS,
  SeasonalRole,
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
  seasonalRole?: SeasonalRole;
  warmWindow?: boolean;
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
  uWindowDaylight: { value: number };
}

interface SeasonUniformBank {
  uSeasonGrassTarget: { value: THREE.Color };
  uSeasonGrassAlt: { value: THREE.Color };
  uSeasonGrassMix: { value: number };
  uSeasonWillowTarget: { value: THREE.Color };
  uSeasonWillowMix: { value: number };
  uSeasonPeachTarget: { value: THREE.Color };
  uSeasonPeachAlt: { value: THREE.Color };
  uSeasonPeachMix: { value: number };
  uSeasonBambooTarget: { value: THREE.Color };
  uSeasonBambooMix: { value: number };
  uSeasonLotusPadTarget: { value: THREE.Color };
  uSeasonLotusPadMix: { value: number };
  uSeasonLotusFlowerTint: { value: THREE.Vector3 };
  uSeasonRoofSnow: { value: number };
}

const keyLightDirVec = new THREE.Vector3(
  FIXED_KEY_LIGHT_DIR[0],
  FIXED_KEY_LIGHT_DIR[1],
  FIXED_KEY_LIGHT_DIR[2],
).normalize();

const initialGrade = TIME_PRESETS.day.grade;
const initialSeasonMat = SEASON_PRESETS.spring.material;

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
  uWindowDaylight: { value: 1 },
};

const SEASON_UNIFORMS: SeasonUniformBank = {
  uSeasonGrassTarget: { value: new THREE.Color(initialSeasonMat.grassTarget) },
  uSeasonGrassAlt: { value: new THREE.Color(initialSeasonMat.grassAltTarget) },
  uSeasonGrassMix: { value: initialSeasonMat.grassMix },
  uSeasonWillowTarget: { value: new THREE.Color(initialSeasonMat.willowTarget) },
  uSeasonWillowMix: { value: initialSeasonMat.willowMix },
  uSeasonPeachTarget: { value: new THREE.Color(initialSeasonMat.peachTarget) },
  uSeasonPeachAlt: { value: new THREE.Color(initialSeasonMat.peachAltTarget) },
  uSeasonPeachMix: { value: initialSeasonMat.peachMix },
  uSeasonBambooTarget: { value: new THREE.Color(initialSeasonMat.bambooTarget) },
  uSeasonBambooMix: { value: initialSeasonMat.bambooMix },
  uSeasonLotusPadTarget: {
    value: new THREE.Color(initialSeasonMat.lotusPadTarget),
  },
  uSeasonLotusPadMix: { value: initialSeasonMat.lotusPadMix },
  uSeasonLotusFlowerTint: {
    value: new THREE.Vector3(...initialSeasonMat.lotusFlowerTint),
  },
  uSeasonRoofSnow: { value: initialSeasonMat.roofSnow },
};

/**
 * Updates the shared whole-page color grade and seasonal uniforms across all stylized Jiangnan materials.
 */
export function applyStylizedGrade(
  timeOfDay: TimeOfDay,
  weather: WeatherType = 'clear',
  season: Season = 'spring',
): void {
  const composed = composeSeasonalGrade(timeOfDay, season, weather);
  STYLIZED_UNIFORMS.uWindowDaylight.value = timeOfDay === 'day' ? 1 : 0;

  STYLIZED_UNIFORMS.uCoolShadowTint.value.set(
    composed.coolShadow[0],
    composed.coolShadow[1],
    composed.coolShadow[2],
  );
  STYLIZED_UNIFORMS.uGradeTint.value.set(
    composed.tint[0],
    composed.tint[1],
    composed.tint[2],
  );
  STYLIZED_UNIFORMS.uGradeShade.value.set(
    composed.shade[0],
    composed.shade[1],
    composed.shade[2],
  );
  STYLIZED_UNIFORMS.uGradeLift.value.set(
    composed.lift[0],
    composed.lift[1],
    composed.lift[2],
  );
  STYLIZED_UNIFORMS.uGradeContrast.value = composed.contrast;
  STYLIZED_UNIFORMS.uGradeSaturation.value = composed.saturation;
  STYLIZED_UNIFORMS.uHemiBlend.value = composed.hemiBlend;

  const s = SEASON_PRESETS[season].material;
  SEASON_UNIFORMS.uSeasonGrassTarget.value.set(s.grassTarget);
  SEASON_UNIFORMS.uSeasonGrassAlt.value.set(s.grassAltTarget);
  SEASON_UNIFORMS.uSeasonGrassMix.value = s.grassMix;
  SEASON_UNIFORMS.uSeasonWillowTarget.value.set(s.willowTarget);
  SEASON_UNIFORMS.uSeasonWillowMix.value = s.willowMix;
  SEASON_UNIFORMS.uSeasonPeachTarget.value.set(s.peachTarget);
  SEASON_UNIFORMS.uSeasonPeachAlt.value.set(s.peachAltTarget);
  SEASON_UNIFORMS.uSeasonPeachMix.value = s.peachMix;
  SEASON_UNIFORMS.uSeasonBambooTarget.value.set(s.bambooTarget);
  SEASON_UNIFORMS.uSeasonBambooMix.value = s.bambooMix;
  SEASON_UNIFORMS.uSeasonLotusPadTarget.value.set(s.lotusPadTarget);
  SEASON_UNIFORMS.uSeasonLotusPadMix.value = s.lotusPadMix;
  SEASON_UNIFORMS.uSeasonLotusFlowerTint.value.set(
    s.lotusFlowerTint[0],
    s.lotusFlowerTint[1],
    s.lotusFlowerTint[2],
  );
  SEASON_UNIFORMS.uSeasonRoofSnow.value = s.roofSnow;
}

const STYLIZED_SHADER_CACHE_KEY = 'jiangnan-stylized-diorama-v3-step11';

function buildSeasonalRoleParsGlsl(role: SeasonalRole): string {
  if (role === 'willowCrown' || role === 'peachCrown' || role === 'gardenCrown') {
    return `${buildSeasonalRoleParsGlsl(role === 'peachCrown' ? 'peach' : 'willow')}\nuniform float uSeasonRoofSnow;`;
  }
  switch (role) {
    case 'grass':
      return /* glsl */ `
uniform vec3 uSeasonGrassTarget;
uniform vec3 uSeasonGrassAlt;
uniform float uSeasonGrassMix;
`;
    case 'willow':
      return /* glsl */ `
uniform vec3 uSeasonWillowTarget;
uniform float uSeasonWillowMix;
`;
    case 'peach':
      return /* glsl */ `
uniform vec3 uSeasonPeachTarget;
uniform vec3 uSeasonPeachAlt;
uniform float uSeasonPeachMix;
`;
    case 'bamboo':
      return /* glsl */ `
uniform vec3 uSeasonBambooTarget;
uniform float uSeasonBambooMix;
`;
    case 'lotusPad':
      return /* glsl */ `
uniform vec3 uSeasonLotusPadTarget;
uniform float uSeasonLotusPadMix;
`;
    case 'lotusFlower':
      return /* glsl */ `
uniform vec3 uSeasonLotusFlowerTint;
`;
    case 'roof':
      return /* glsl */ `
uniform float uSeasonRoofSnow;
`;
    case 'none':
    default:
      return '';
  }
}

function buildSeasonalRoleAlbedoGlsl(role: SeasonalRole): string {
  if (role === 'willowCrown' || role === 'peachCrown' || role === 'gardenCrown') {
    return `${buildSeasonalRoleAlbedoGlsl(role === 'peachCrown' ? 'peach' : 'willow')}
      vec3 jCrownN = normalize(inverseTransformDirection(geometryNormal, viewMatrix));
      float jCrownSnow = smoothstep(0.28, 0.84, jCrownN.y) * uSeasonRoofSnow * 0.82;
      jiangnanAlbedo = mix(jiangnanAlbedo, vec3(0.76, 0.81, 0.85), jCrownSnow);
    `;
  }
  switch (role) {
    case 'grass':
      return /* glsl */ `
  if ( uSeasonGrassMix > 0.001 ) {
    float jGrassPatch = 0.5 + 0.5
      * sin( vJiangnanWorld.x * 0.17 + sin( vJiangnanWorld.z * 0.13 ) * 1.4 )
      * cos( vJiangnanWorld.z * 0.19 - cos( vJiangnanWorld.x * 0.11 ) );
    vec3 jGrassTarget = mix( uSeasonGrassTarget, uSeasonGrassAlt, smoothstep( 0.25, 0.78, jGrassPatch ) );
    float jGrassLuma = dot( jiangnanAlbedo, vec3( 0.2126, 0.7152, 0.0722 ) );
    vec3 jGrassShaded = jGrassTarget * clamp( jGrassLuma / 0.40, 0.72, 1.24 );
    jiangnanAlbedo = mix( jiangnanAlbedo, jGrassShaded, uSeasonGrassMix );
  }
`;
    case 'willow':
      return /* glsl */ `
  if ( uSeasonWillowMix > 0.001 ) {
    float jWillowLuma = dot( jiangnanAlbedo, vec3( 0.2126, 0.7152, 0.0722 ) );
    vec3 jWillowShaded = uSeasonWillowTarget * clamp( jWillowLuma / 0.22, 0.68, 1.30 );
    jiangnanAlbedo = mix( jiangnanAlbedo, jWillowShaded, uSeasonWillowMix );
  }
`;
    case 'peach':
      return /* glsl */ `
  if ( uSeasonPeachMix > 0.001 ) {
    float jPeachWave = 0.5 + 0.5 * sin( vJiangnanWorld.x * 0.27 + vJiangnanWorld.z * 0.31 );
    vec3 jPeachTarget = mix( uSeasonPeachTarget, uSeasonPeachAlt, smoothstep( 0.20, 0.80, jPeachWave ) );
    float jPeachLuma = dot( jiangnanAlbedo, vec3( 0.2126, 0.7152, 0.0722 ) );
    // Keep dark twigs dark while shifting petal/leaf pigment
    float jPetalMask = smoothstep( 0.08, 0.24, jPeachLuma );
    vec3 jPeachShaded = jPeachTarget * clamp( jPeachLuma / 0.52, 0.68, 1.22 );
    jiangnanAlbedo = mix( jiangnanAlbedo, jPeachShaded, uSeasonPeachMix * jPetalMask );
  }
`;
    case 'bamboo':
      return /* glsl */ `
  if ( uSeasonBambooMix > 0.001 ) {
    float jBambooLuma = dot( jiangnanAlbedo, vec3( 0.2126, 0.7152, 0.0722 ) );
    vec3 jBambooShaded = uSeasonBambooTarget * clamp( jBambooLuma / 0.16, 0.72, 1.28 );
    jiangnanAlbedo = mix( jiangnanAlbedo, jBambooShaded, uSeasonBambooMix );
  }
`;
    case 'lotusPad':
      return /* glsl */ `
  if ( uSeasonLotusPadMix > 0.001 ) {
    jiangnanAlbedo = mix( jiangnanAlbedo, uSeasonLotusPadTarget, uSeasonLotusPadMix );
  }
`;
    case 'lotusFlower':
      return /* glsl */ `
  jiangnanAlbedo *= uSeasonLotusFlowerTint;
`;
    case 'roof':
      return /* glsl */ `
  if ( uSeasonRoofSnow > 0.001 ) {
    vec3 jRoofWorldN = normalize( inverseTransformDirection( geometryNormal, viewMatrix ) );
    float jRoofUp = smoothstep( 0.30, 0.72, jRoofWorldN.y );
    // Preserve dark tile grooves while dusting tile crowns & eaves with thin winter snow
    float jTileLuma = dot( jiangnanAlbedo, vec3( 0.2126, 0.7152, 0.0722 ) );
    float jRibCrown = smoothstep( 0.032, 0.115, jTileLuma );
    float jSnowDrift = 0.80 + 0.20 * sin( vJiangnanWorld.x * 0.41 + vJiangnanWorld.z * 0.37 ) * cos( vJiangnanWorld.z * 0.29 - vJiangnanWorld.x * 0.23 );
    float jSnowAmt = clamp( jRoofUp * ( 0.26 + 0.74 * jRibCrown ) * jSnowDrift * uSeasonRoofSnow, 0.0, 0.66 );
    vec3 jSnowAlbedo = vec3( 0.76, 0.81, 0.85 );
    jiangnanAlbedo = mix( jiangnanAlbedo, jSnowAlbedo, jSnowAmt );
  }
`;
    case 'none':
    default:
      return '';
  }
}

function buildStylizedOutgoingGlsl(role: SeasonalRole, warmWindow = false): string {
  const seasonalAlbedo = buildSeasonalRoleAlbedoGlsl(role);
  return /* glsl */ `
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
  vec3 jiangnanAlbedo = diffuseColor.rgb;
  ${seasonalAlbedo}
  vec3 jiangnanGraded = evalJiangnanStylizedSurface(
    jiangnanAlbedo,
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
      jiangnanWarmSpill += jiangnanAlbedo * jPtInc.color * ( jPtNdotL * 0.22 );
    }
  #endif

  ${warmWindow ? `
  vec3 jWindowN = normalize(inverseTransformDirection(geometryNormal, viewMatrix));
  float jWindowShade = 1.0 - smoothstep(-0.15, 0.65, dot(jWindowN, uKeyLightDirWorld));
  totalEmissiveRadiance *= mix(1.0, mix(0.12, 0.85, jWindowShade), uWindowDaylight);
  totalEmissiveRadiance = min(totalEmissiveRadiance, vec3(0.62, 0.54, 0.38));
  ` : ''}
  // Emissive is added after the night grade, with a separate cream-pane budget.
  vec3 outgoingLight = jiangnanGraded + jiangnanWarmSpill + totalEmissiveRadiance;
  ${warmWindow ? 'outgoingLight = min(outgoingLight, vec3(0.88, 0.82, 0.68));' : ''}
`;
}

const STYLIZED_PARS_GLSL = /* glsl */ `
uniform vec3 uKeyLightDirWorld;
uniform vec3 uCoolShadowTint;
uniform vec3 uGradeTint;
uniform vec3 uGradeShade;
uniform vec3 uGradeLift;
uniform float uGradeContrast;
uniform float uGradeSaturation;
uniform float uHemiBlend;
uniform float uWindowDaylight;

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

/**
 * Original stylized gouache-and-ink diorama material factory:
 * replaces standard PBR diffuse/specular accumulation with 5-band stepped directional lighting,
 * cool blue-violet shadow pigment shift, and whole-page day/dusk/night + seasonal color grading.
 */
export function createMatteMaterial(
  options: MatteMaterialOptions,
): THREE.MeshStandardMaterial {
  const seasonalRole: SeasonalRole = options.seasonalRole ?? 'none';
  const roleKey =
    seasonalRole === 'none'
      ? STYLIZED_SHADER_CACHE_KEY
      : `${STYLIZED_SHADER_CACHE_KEY}:${seasonalRole}`;
  const cacheKey = options.warmWindow ? `${roleKey}:cream-window` : roleKey;
  const seasonalParsGlsl = buildSeasonalRoleParsGlsl(seasonalRole);
  const outgoingGlsl = buildStylizedOutgoingGlsl(seasonalRole, options.warmWindow);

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

  mat.customProgramCacheKey = (): string => cacheKey;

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
    shader.uniforms.uWindowDaylight = STYLIZED_UNIFORMS.uWindowDaylight;
    if (seasonalRole !== 'none') {
      Object.assign(shader.uniforms, SEASON_UNIFORMS);
    }

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec3 vJiangnanWorld;\n${GROUND_GLSL}\n${STYLIZED_PARS_GLSL}\n${seasonalParsGlsl}`,
      )
      .replace(
        'vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;',
        outgoingGlsl,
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
  line.userData.inkLegacyEdge = true;
  line.renderOrder = 2;
  mesh.add(line);
  return line;
}
