import * as T from 'three'
import { Reflector } from 'three/examples/jsm/objects/Reflector.js'
import { atmosphere, type Studio } from './studio'

export function lake(studio:Studio){
  const group=new T.Group()
  const pond=new Reflector(new T.CircleGeometry(1,128),{
    textureWidth:1024,textureHeight:576,multisample:0,clipBias:.001,
    shader:{
      name:'YQ / rippled planar reflection',
      uniforms:{color:{value:null},textureMatrix:{value:null},tDiffuse:{value:null},closeView:{value:0}},
      vertexShader:`uniform mat4 textureMatrix;varying vec4 positionR;varying vec3 wp;
        void main(){positionR=textureMatrix*vec4(position,1.);
          wp=(modelMatrix*vec4(position,1.)).xyz;
          gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}`,
      fragmentShader:atmosphere+`
        uniform sampler2D tDiffuse;
        uniform float closeView;
        varying vec4 positionR;
        varying vec3 wp;
        float water(vec2 p){
          return .56*noise2(p*vec2(1.2,2.71)+time*.56)
            +.34*noise2(p*vec2(2.6,5.7)-time*.69)
            +.1*noise2(p*vec2(11.6,20.8)+time*.42);
        }
        void main(){
          vec2 p=wp.xz;
          float s=water(p);
          vec2 grad=vec2(water(p+vec2(.05,0.)),water(p+vec2(0.,.04)))-s;
          vec3 N=normalize(vec3(grad.x*.47,1.,grad.y*.58));
          vec3 V=normalize(cameraPosition-wp);
          float f=pow(1.-sat(dot(V,N)),3.);
          vec3 reflection=skyColor(reflect(-V,N));
          if(closeView>.5){
            vec2 clip=positionR.xy/positionR.w;
            reflection=texture2D(tDiffuse,clip+grad*vec2(.046,.082)).rgb;
          }
          vec3 col=mix(vec3(.009,.40,.38),vec3(.001,.102,.159),dark);
          col+=teal*.132*pow(s,2.5);
          col=mix(col,reflection,.265+.66*f);
          float radius=length(wp.xz/vec2(26.,12.5));
          col+=dark*teal*exp(-max(0.,1.-radius)*35.)*.69;
          col+=mix(teal,honey,.21)*.62*exp(-abs(length((p-vec2(-5.,0.))*vec2(.56,1.))-3.68+s*.11)*6.9);
          gl_FragColor=vec4(haze(wp,col),1.);
        }`
    }
  })
  const waterMat=pond.material as T.ShaderMaterial
  Object.assign(waterMat.uniforms,studio.uniforms)
  const mirror=pond.onBeforeRender.bind(pond)
  pond.onBeforeRender=(...args)=>{if(waterMat.uniforms.closeView.value)mirror(...args)}
  pond.scale.set(26,12.5,1)
  pond.position.y=.406
  pond.rotation.x=-Math.PI/2
  group.add(pond)
  // A belt of arc jets around the central ribbon.
  const geometry=new T.BufferGeometry()
  const data=new Float32Array(38*60*3)
  for(let i=0;i<data.length;i+=3){
    data[i]=Math.floor(i/180)/38*Math.PI*2
    data[i+1]=((i/3)%60)/60
    data[i+2]=Math.sin(i*93)
  }
  geometry.setAttribute('position',new T.BufferAttribute(data,3))
  const jets=new T.Points(geometry,new T.ShaderMaterial({
    uniforms:studio.uniforms,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`uniform float time;varying float energy;
      void main(){
        float a=position.x,j=position.z;
        float t=fract(position.y+time*(.68+.035*j));
        float h=1.6+1.35*sin(3.*a-time*1.34)*sin(time*.83);
        float r=(1.-.18*t)+.008*j;
        vec3 pos=vec3(-5.+r*cos(a)*7.55,.46+4.*t*(1.-t)*h+j*.038,r*sin(a)*4.65);
        vec4 p=viewMatrix*vec4(pos,1.);
        gl_Position=projectionMatrix*p;
        gl_PointSize=clamp(49./-p.z,1.,4.);
        energy=.29+.11*j;
      }`,
    fragmentShader:`varying float energy;uniform float dark;
      void main(){gl_FragColor=vec4(.29,.82,1.46,energy*(.48+dark*.66)*(1.-smoothstep(.09,.5,length(gl_PointCoord-.5))));}`
  }))
  jets.frustumCulled=false
  group.add(jets)
  return {group,tick(near:boolean){waterMat.uniforms.closeView.value=Number(near)},dispose(){pond.dispose()}}
}
