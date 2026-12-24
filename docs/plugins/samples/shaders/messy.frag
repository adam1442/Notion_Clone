#version 450
layout(location=0) out vec4 o;
uniform float  t;
float wave(float x){return sin(x*3.14+t);}
void main(){for(int i=0;i<4;++i){if(i>1){o+=vec4(wave(float(i)));}else{o-=vec4(0.1);}}}
