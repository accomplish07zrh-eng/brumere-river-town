import * as T from 'three'
import { air } from '#lythomere/atmosphere/brumere-surface-finishes/surfaces.js'
import { valleyLight } from './light.js'

export function valleySky(scene) {
  const uniforms = { fog:air.fog, sunlit:valleyLight.mistLight, shade:valleyLight.mistShade,
    cloud:valleyLight.cloud, driftA:valleyLight.bankA, driftB:valleyLight.bankB, blendBank:valleyLight.bankBlend }
  const material = new T.ShaderMaterial({uniforms, depthTest:false,depthWrite:false,
    vertexShader:`varying vec2 v;void main(){v=position.xy;gl_Position=vec4(position.xy,.99999,1.);}`,
    fragmentShader:`varying vec2 v;uniform vec3 fog,sunlit,shade;uniform vec2 driftA,driftB;uniform float cloud,blendBank;
      float layer(vec2 offset){vec2 p=v*vec2(2.4,3.6)+offset*.021;return .5+.20*sin(p.x+p.y*.36)+.18*cos(p.y-p.x*.42)+.09*sin(p.x*1.81+p.y);}
      void main(){float cover=mix(layer(driftA),layer(driftB),blendBank);vec3 sky=mix(shade,sunlit,.56+.26*cover+.09*v.y);
      gl_FragColor=vec4(mix(fog,sky,.18+.24*cloud),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,})
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3))
  const sky=new T.Mesh(geometry,material)
  sky.frustumCulled=false;sky.renderOrder=-100;sky.name='Distant valley sky';scene.add(sky)
}
