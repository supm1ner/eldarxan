/** A drift is sustained sideways travel of the body, not a held key or a
 * single rear-wheel spike. Time, metres and direction are measured by the
 * same fixed-step physics loop on both maps. No frame-rate-dependent payout. */
export type DriftState="idle"|"building"|"scoring"|"transition";
type DriftInput={
 dt:number; speed:number; lateral:number; forward:number; slip:number; yawRate:number;
 travelled:number; blocked:boolean;
};
export type DriftAward={seconds:number;angle:number;distance:number;points:number;linked:boolean};
export const DRIFT_SECONDS=.65,DRIFT_METRES=4.0,DRIFT_LINK_GAP=.46;
const radToDeg=180/Math.PI;
const clamp=(x:number,lo:number,hi:number)=>Math.max(lo,Math.min(x,hi));
export class DriftJudge {
 state:DriftState="idle";
 angle=0;slip=0;distance=0;seconds=0;segments=0;points=0;
 private gap=0;private direction=0;private paidDirection=0;
 private segmentTime=0;private segmentDistance=0;private segmentAngle=0;private pending=0;
 private clearSegment(){this.segmentTime=this.segmentDistance=this.segmentAngle=this.pending=0;}
 reset(){
   this.state="idle";this.distance=this.seconds=this.segments=this.points=0;
   this.gap=this.direction=this.paidDirection=0;this.clearSegment();
 }
 update(i:DriftInput):DriftAward|undefined{
   const {dt,speed,lateral,forward,slip,yawRate,travelled,blocked}=i;
   if(![dt,speed,lateral,forward,slip,yawRate,travelled].every(Number.isFinite)||dt<=0||dt>.05){this.reset();this.angle=this.slip=0;return;}
   const magnitude=Math.hypot(speed,lateral),body=Math.atan2(lateral,Math.max(1,Math.abs(speed)));
   this.angle=body*radToDeg;this.slip=slip*radToDeg;
   // Block reverse, near-zero translation, walls, and parking. Abnormally
   // large reported movement (impulse/teleport) cannot count as tyre travel.
   const hard=blocked||speed<7.2||forward<5.8||magnitude<8||Math.abs(yawRate)>2.05||Math.abs(body)>.98||Math.abs(slip)>1.0;
   const movement=Math.min(Math.max(0,travelled),magnitude*dt*1.12);
   if(hard||movement<dt*3.5){this.reset();return;}
   const started=this.state!=="idle",rear=Math.abs(slip),a=Math.abs(body);
   const qualified=a>=(started?.095:.105)&&rear>=(started?.146:.181)&&Math.sign(body)===Math.sign(slip);
   if(!qualified){
     if(!started)return;
     // Neutral countersteer & side changes preserve a chain briefly but
     // never earn points during the crossover. Interrupted fragments cannot
     // be stitched into a paid segment after a long straight.
     this.gap+=dt;this.state="transition";
     if(this.gap>.16)this.clearSegment();
     if(this.gap>DRIFT_LINK_GAP||(!this.segments&&this.gap>.18))this.reset();
     return;
   }
   const side=Math.sign(body);
   if(this.direction&&side!==this.direction)this.clearSegment();
   this.direction=side;this.gap=0;
   this.state=this.segments?"scoring":"building";
   this.seconds+=dt;this.distance+=movement;
   this.segmentTime+=dt;this.segmentDistance+=movement;this.segmentAngle+=slip*dt;
   // Travel through controlled angles is rewarded; a spectacular near-spin
   // should not outrank a controlled arc. Relative weighting keeps the
   // previous score order of magnitude without rewarding standing slip.
   const effective=Math.min(.57,Math.max(a,rear*.7));
   const control=1-.42*clamp((a-.59)/.34,0,1);
   this.pending+=movement*effective*9*control;
   if(this.segmentTime+1e-8<DRIFT_SECONDS||this.segmentDistance+1e-8<DRIFT_METRES)return;
   const linked=this.paidDirection!==0&&this.paidDirection!==side;
   const award={seconds:this.segmentTime,angle:this.segmentAngle/this.segmentTime,distance:this.segmentDistance,
       points:Math.max(1,Math.round(this.pending*(linked?1.12:1))),linked};
   this.paidDirection=side;this.segments++;this.state="scoring";this.clearSegment();
   return award;
 }
 addPoints(points:number){this.points+=points;}
 get label(){
   const angle=Math.round(Math.abs(this.angle));
   if(this.state==="building")return "Вход в занос · "+angle+"°";
   if(this.state==="transition")return this.segments?"Связка · "+Math.round(this.distance)+" м":"";
   if(this.state==="scoring")return "Дрифт · "+angle+"° · "+Math.round(this.distance)+" м · +"+this.points;
   return "";
 }
}
