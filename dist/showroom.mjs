// Fixed-camera showroom framing. The display object, never the camera, rotates.
// The camera always stays in front of the rear wall. Framing is derived from the
// full 360-degree swept cylinder of the centred vehicle, independent of yaw.
export function showroomLayout(width,height) {
  const w=Math.max(1,width),h=Math.max(1,height),aspect=w/h,portrait=aspect<=1;
  const compact=h<500&&!portrait,wide=aspect>2.05;
  return {w,h,aspect,portrait,centerX:portrait?.50:(wide?.56:.55),centerY:portrait?(aspect<.65?.436:.457):.536,
    halfWidth:portrait?.985:compact?.791:.795,
    topY:portrait?.229:.225,bottomY:portrait?(aspect<.65?.616:.676):.826,
    fov:portrait?28:22,elevation:Math.PI*(portrait?9.5:7)/180};
}
export function showroomFrame(bounds,width,height,studio=null) {
  const layout=showroomLayout(width,height);
  if(studio){
    layout.centerX=.5;
    layout.centerY=layout.portrait?(layout.aspect<.65?.407:.439):.465;
    layout.topY=layout.portrait?.212:.15;
    layout.bottomY=layout.portrait?(layout.aspect<.65?.558:.622):.757;
    layout.elevation+=Math.max(-4,Math.min(13,studio.tilt||0))*Math.PI/180;
  }
  const {aspect,halfWidth,centerY,topY,bottomY,elevation,fov}=layout;
  const radius=Math.max(.1,bounds.radius),yMin=bounds.yMin,yMax=bounds.yMax;
  const focusY=(yMin+yMax)*.5;
  const tan=Math.tan(fov*Math.PI/360),sy=Math.sin(elevation),cy=Math.cos(elevation);
  const ndcTop=2*(centerY-topY),ndcBottom=2*(bottomY-centerY);
  // Closed-form support of the horizontal swept circle along the screen axes.
  // For each Y extremum, local view-space depth is
  // D - (dy*sin(elev) + z*cos(elev)). Solve the four frustum inequalities
  // for the minimum D, maximizing each over x²+z²<=radius².
  const horizontal=radius*Math.hypot(cy,1/(tan*aspect*halfWidth));
  const verticalTop=radius*Math.abs(cy-sy/(tan*ndcTop));
  const verticalBottom=radius*Math.abs(cy+sy/(tan*ndcBottom));
  let minDistance=radius*cy+.35;
  for (const y of [yMin,yMax]) {
    const dy=y-focusY;
    minDistance=Math.max(minDistance,
      horizontal+dy*sy,
      verticalTop+dy*(sy+cy/(tan*ndcTop)),
      verticalBottom+dy*(sy-cy/(tan*ndcBottom)));
  }
  const distance=minDistance*1.013+.018;
  return {...layout,halfWidth:halfWidth+2*Math.abs(layout.centerX-.5),radius,focusY,distance,
    cameraX:0,cameraY:focusY+sy*distance,cameraZ:cy*distance,
    targetX:0,targetY:focusY,targetZ:0,
    near:.08,far:Math.max(160,distance+100)};
}
export function fitShowroomCamera(camera,bounds,width,height,studio=null) {
  const f=showroomFrame(bounds,width,height,studio);
  camera.fov=f.fov;
  camera.near=f.near;camera.far=f.far;
  // View offset shifts the principal point upward without tilting the room or
  // moving the camera into the ground. It targets the unobstructed UI region.
  camera.setViewOffset(f.w,f.h,(.5-f.centerX)*f.w,(.5-f.centerY)*f.h,f.w,f.h);
  camera.position.set(f.cameraX,f.cameraY,f.cameraZ);
  camera.lookAt(f.targetX,f.targetY,f.targetZ);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  return f;
}
