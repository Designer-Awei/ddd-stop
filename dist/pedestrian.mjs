import * as T from './vendor/three.module.min.js';
const mat=(c,r=.85)=>new T.MeshStandardMaterial({color:c,roughness:r});
const fabric=mat(0x374956),trouser=mat(0x25313a),skin=mat(0xd0a180,.66),vest=mat(0xe1bf46),stripe=mat(0xddedee,.36),shoe=mat(0x172129),hair=mat(0x302a24);
function ell(p,m,x,y,z,a,b,c){let o=new T.Mesh(new T.SphereGeometry(1,14,10),m);o.position.set(x,y,z);o.scale.set(a,b,c);o.castShadow=true;p.add(o);return o;}
function limb(parent,x,y,z,m,length,r0,r1){let g=new T.Group();g.position.set(x,y,z);parent.add(g);let o=new T.Mesh(new T.CylinderGeometry(r0,r1,length,12),m);o.position.y=-length/2;o.castShadow=true;g.add(o);ell(g,m,0,0,0,r0,r0,r0);return g;}
export function makePedestrian(){let p=new T.Group(),body=new T.Group();p.add(body);
 ell(body,trouser,0,.86,0,.18,.19,.12);
 ell(body,vest,0,1.17,0,.225,.30,.14);
 ell(body,fabric,0,1.34,0,.22,.105,.13);
 for(let sign of [-1,1]){ell(body,stripe,sign*.124,1.18,.12,.024,.22,.018);ell(body,stripe,sign*.124,1.18,-.12,.024,.22,.018);}
 ell(body,stripe,0,.99,0,.215,.022,.143);
 ell(body,skin,0,1.43,0,.064,.10,.063);ell(body,skin,0,1.58,0,.109,.139,.102);
 ell(body,hair,0,1.665,-.012,.112,.073,.105);
 ell(body,skin,0,1.565,.103,.024,.033,.022);
 let legs=[],arms=[];
 for(let sign of [-1,1]){
  let upper=limb(body,sign*.105,.86,0,trouser,.41,.080,.064),lower=limb(upper,0,-.41,0,trouser,.37,.061,.045);ell(lower,shoe,0,-.365,.045,.065,.045,.125);legs.push({upper,lower});
  let arm=limb(body,sign*.225,1.31,0,fabric,.28,.066,.047),fore=limb(arm,0,-.28,0,fabric,.245,.047,.035);arm.rotation.z=sign*.12;ell(fore,skin,0,-.25,0,.04,.07,.032);arms.push({arm,fore});
 }
 p.userData={body,legs,arms};return p;
}
export function posePedestrian(obj,p){obj.position.set(p.x,p.y,p.z);obj.rotation.y=p.yaw;let t=p.walk*9,move=p.moving?1:0;
 for(let i=0;i<2;i++){let swing=Math.sin(t+i*Math.PI)*.54*move;let {upper,lower}=obj.userData.legs[i];upper.rotation.x=swing+(p.y>.02?-.24:0);lower.rotation.x=Math.max(0,-swing)*.55+(p.y>.02?.46:0);
 const {arm,fore}=obj.userData.arms[i];arm.rotation.x=-swing*.72;fore.rotation.x=-.24-Math.max(0,swing)*.28;}
 obj.userData.body.position.y=p.moving?Math.sin(t*2)*.014:0;
}
