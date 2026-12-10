export function heartBurst(previous:number|null,current:number){
 if(!Number.isSafeInteger(current)||current<0||current>1000000000)return {high:previous,count:0};
 if(previous===null)return {high:current,count:0};
 return {high:Math.max(previous,current),count:Math.max(0,Math.min(5,current-previous))};
}
export function giftPrice(value:number){return Number.isSafeInteger(value)&&value>0&&value<=1000000;}
