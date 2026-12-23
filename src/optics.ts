import * as T from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'

const vs=`varying vec2 q;
  void main(){q=uv; gl_Position=vec4(position.xy,0.,1.);}`

const down=`
varying vec2 q;
uniform sampler2D inputTex;
uniform vec2 pixel;
uniform float cutoff;
void main(){
 vec3 x=texture2D(inputTex,q).rgb*4.;
 vec2 o=pixel*.89;
 x+=texture2D(inputTex,q+o).rgb+texture2D(inputTex,q-o).rgb;
 x+=texture2D(inputTex,q+vec2(-o.x,o.y)).rgb+texture2D(inputTex,q+vec2(o.x,-o.y)).rgb;
 x*=.125;
 float luminance=dot(x,vec3(.225,.62,.155));
 if(cutoff>.0)x*=smoothstep(cutoff*.29,cutoff*1.39,luminance);
 gl_FragColor=vec4(min(x,vec3(15.)),1.);
}`

const up=`
varying vec2 q;
uniform sampler2D inputTex,smallTex;
uniform vec2 pixel;
void main(){
 vec2 a=pixel*vec2(.94,.66);
 vec3 x=texture2D(smallTex,q).rgb*4.;
 x+=texture2D(smallTex,q+vec2(a.x,0.)).rgb+texture2D(smallTex,q-vec2(a.x,0.)).rgb;
 x+=texture2D(smallTex,q+vec2(0.,a.y)).rgb+texture2D(smallTex,q-vec2(0.,a.y)).rgb;
 gl_FragColor=vec4(texture2D(inputTex,q).rgb*.31+x*.1025,1.);
}`

const final=`
uniform sampler2D beauty,glares,flare,depthMap;
uniform vec4 optical; // near, far, focal plane distance (m), aperture at 1080p
uniform float fade;
uniform vec2 pixel;
uniform float dark,amount,clock,film;
varying vec2 q;
vec3 tonemap(vec3 c){
  // Gentle highlight shoulder, retaining hue in high-energy cyan and sodium strips.
  c=max(c,vec3(0.));
  vec3 a=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);
  return mix(a,c/(.86+c),.21);
}
float hash(vec2 v){return fract(52.982*fract(dot(v,vec2(.06711,.005837))));}

// A thin-lens circle of confusion in pixels, followed by a coarse-to-fine
// gather. Mip filtering softens distant windows without smearing the focal plane.
vec3 throughGlass(vec2 p, vec2 shift){
  vec3 c=textureLod(beauty,p,0.).rgb;
  if(optical.w>0.){
    float z=texture2D(depthMap,p).r;
    float depth=optical.x*optical.y/max(.0001,optical.y-z*(optical.y-optical.x));
    float blur=optical.w*min(2.18,abs(1.-optical.z/depth));
    if(blur>.5){
      vec2 span=pixel*vec2(.82,1.12)*blur;
      vec2 seed=vec2(.49,.86);
      float lod=max(0.,log2(max(1.,.5*blur)));
      vec3 taps=c;
      float weight=1.;
      for(int i=0;i<12;i++){
        float r=sqrt((float(i)+.5)/12.);
        vec2 v=p+seed*r*span;
        vec3 col=textureLod(beauty,v,lod).rgb;
        float highlight=min(1.4,dot(col,vec3(.22,.67,.11)));
        taps+=col*(1.+.48*highlight);
        weight+=1.+.48*highlight;
        seed=mat2(-.73737,-.67549,.67549,-.73737)*seed;
      }
      return mix(c,taps/weight,smoothstep(.5,1.4,blur));
    }
  }
  c.r=textureLod(beauty,p+shift,0.).r;
  c.b=textureLod(beauty,p-shift,0.).b;
  return c;
}
void main(){
 vec2 centered=q-.5;
 float corner=dot(centered,centered);
 vec2 shift=centered*corner*.00165*amount;
 vec3 c=throughGlass(q,shift);
 vec3 g=texture2D(glares,q).rgb;
 vec3 streak=vec3(.0);
 for(int i=-7;i<=7;i++){
   float d=float(i);
   vec3 v=texture2D(flare,q+vec2(d*.009,0.)).rgb;
   streak+=max(v-vec3(.04),vec3(0.))*exp(-.24*abs(d));
 }
 c+=g*amount*mix(.13,.66,dark);
 c+=streak*vec3(.023,.032,.062)*amount*dark;
 c*=1.-smoothstep(.035,.53,corner)*(.27+.22*film);
 c*=mix(.9,1.19,dark);
 c=tonemap(c);
 // Split-tone grade: cold indigo shadow floor, neutral white point, warm practicals.
 c=mix(vec3(dot(c,vec3(.21,.72,.07))),c,mix(.995,1.052,dark));
 c+=vec3(.0018,.005,.013)*dark;
 c*=mix(vec3(1.),vec3(.978,1.007,1.038),dark);
 gl_FragColor=vec4(max(c,vec3(0.)),1.);
 #include <colorspace_fragment>
 gl_FragColor.rgb+=(hash(gl_FragCoord.xy+floor(clock*24.))-.5)*(.004+.011*film);
 gl_FragColor.rgb*=fade;
}`

export function optics(renderer:T.WebGLRenderer) {
  const hdr=renderer.extensions.has('EXT_color_buffer_float')||renderer.extensions.has('EXT_color_buffer_half_float')
  const type=hdr?T.HalfFloatType:T.UnsignedByteType
  const samples=Math.min(4,renderer.capabilities.maxSamples)
  const depth=new T.DepthTexture(4,4,T.UnsignedIntType)
  const rt=new T.WebGLRenderTarget(4,4,{type,samples,depthBuffer:true,depthTexture:depth,
    generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter})
  const targets=Array.from({length:6},()=>new T.WebGLRenderTarget(4,4,{type,depthBuffer:false}))
  const add=targets.slice(1).map(()=>new T.WebGLRenderTarget(4,4,{type,depthBuffer:false}))
  const pixel=new T.Vector2(1,1)
  const values={pixel:{value:pixel},beauty:{value:rt.texture},inputTex:{value:rt.texture},smallTex:{value:rt.texture},
    cutoff:{value:.46},glares:{value:add[0].texture},flare:{value:targets[2].texture},
    optical:{value:new T.Vector4()},fade:{value:1},depthMap:{value:depth},dark:{value:1},amount:{value:1},clock:{value:0},film:{value:0}}
  const make=(fragmentShader:string)=>new T.ShaderMaterial({
    vertexShader:vs,fragmentShader,uniforms:values,depthTest:false,depthWrite:false
  })
  const curtain=new T.ShaderMaterial({
    uniforms:{strength:{value:0}},vertexShader:vs,
    fragmentShader:`varying vec2 q;uniform float strength;
      void main(){gl_FragColor=vec4(.002,.007,.02,strength);}`,
    depthTest:false,depthWrite:false,transparent:true
  })
  const high=make(down),low=make(up),grade=make(final)
  const quad=new FullScreenQuad(grade)
  let fast=false
  function size(w:number,h:number,light=false){
    fast=light
    if(rt.samples!==(fast?0:samples)){
      rt.samples=fast?0:samples
      rt.texture.generateMipmaps=!fast
      rt.texture.minFilter=fast?T.LinearFilter:T.LinearMipmapLinearFilter
      rt.dispose()
    }
    rt.setSize(w,h)
    for(let i=0;i<targets.length;i++) {
      w=Math.max(1,w>>1)
      h=Math.max(1,h>>1)
      targets[i].setSize(w,h)
      if(i<add.length)add[i].setSize(w,h)
    }
  }
  function draw(scene:T.Scene,camera:T.PerspectiveCamera,night:boolean,t:number,film:boolean,power:number,
    inset?:{scene:T.Scene;veil:number},focus=50,iris=0,fade=1) {
    renderer.setRenderTarget(rt)
    if(!inset||inset.veil<1)renderer.render(scene,camera)
    else renderer.clear()
    if(inset){
      const auto=renderer.autoClear
      renderer.autoClear=false
      if(inset.veil>0){
        curtain.uniforms.strength.value=inset.veil
        quad.material=curtain
        quad.render(renderer)
        renderer.clearDepth()
      }
      renderer.render(inset.scene,camera)
      renderer.autoClear=auto
    }
    const glows=power>.01&&!fast
    if(glows){
      let prev=rt
      quad.material=high
      for(let i=0;i<targets.length;i++){
        values.inputTex.value=prev.texture
        values.cutoff.value=i===0?(night ? .44:.98):0
        pixel.set(1/prev.width,1/prev.height)
        renderer.setRenderTarget(targets[i])
        high.uniformsNeedUpdate=true
        quad.render(renderer)
        prev=targets[i]
      }
      quad.material=low
      for(let i=add.length-1;i>=0;i--){
        values.inputTex.value=targets[i].texture
        values.smallTex.value=prev.texture
        pixel.set(1/prev.width,1/prev.height)
        renderer.setRenderTarget(add[i])
        low.uniformsNeedUpdate=true
        quad.render(renderer)
        prev=add[i]
      }
    }
    values.dark.value=Number(night)
    values.fade.value=fade
    values.optical.value.set(camera.near,camera.far,focus,fast?0:iris*rt.height/1080)
    values.amount.value=glows?power:0
    values.clock.value=t
    values.film.value=Number(film)
    pixel.set(1/rt.width,1/rt.height)
    quad.material=grade
    grade.uniformsNeedUpdate=true
    renderer.setRenderTarget(null)
    quad.render(renderer)
  }
  function dispose(){
    for(const target of [rt,...targets,...add])target.dispose()
    for(const m of [high,low,grade,curtain])m.dispose()
    quad.dispose()
  }
  return {size,draw,dispose}
}
