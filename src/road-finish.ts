// Linear-colour material gains shared by both road renderers.
// Broad albedo modulation must stay subtle: lamps and wet specular response
// provide the dominant contrast. A sealed seam can be darker at millimetre
// scale; the repaired field itself cannot turn into a black decal.
export const ROAD_FINISH=Object.freeze({
 dryDiffuse:1.09,wetDiffuse:.87,rutLoss:.14,sealLoss:.40,
 patchDiffuseMin:.86,patchDiffuseMax:.95,patchSeamLoss:.29
});
export const roadFinishGLSL=`
 float asphaltDiffuse(float damp){
   return mix(${ROAD_FINISH.dryDiffuse},${ROAD_FINISH.wetDiffuse},damp);
 }
 float asphaltRut(float coverage){return 1.-${ROAD_FINISH.rutLoss}*coverage;}
 float asphaltSeal(float coverage){return 1.-${ROAD_FINISH.sealLoss}*coverage;}
 float asphaltPatch(float age,float edge,float distanceToEye){
   float near=1.-smoothstep(42.,85.,distanceToEye);
   return mix(1.,mix(${ROAD_FINISH.patchDiffuseMin},${ROAD_FINISH.patchDiffuseMax},age),near)*(1.-${ROAD_FINISH.patchSeamLoss}*edge*near);
 }
`;
