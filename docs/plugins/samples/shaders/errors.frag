#version 450 core
layout(location = 0) out vec4 fragColor;

void main()
{
    float a = vec3(1.0);        // error: cannot convert vec3 to float
    fragColor = vec4(missing);  // error: undeclared identifier
    fragColor = texture2D(a);   // error: texture2D was removed from core
}
