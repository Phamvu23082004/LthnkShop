"use client";
import { useActionState,useEffect,useId,useLayoutEffect,useRef,useState } from "react";
import { createPortal } from "react-dom";
import { changeStatus,markOrderFullyPaid,type OrderActionState } from "@/features/orders/actions";
import { statuses,statusLabels,type OrderStatus } from "@/features/orders/domain";
import { StatusBadge } from "@/components/orders/status-badge";
import { Button } from "@/components/ui/button";
import { formatVnd } from "@/lib/format";

const openMenuEvent="lthnk:open-order-status-menu";
type Position={left:number;top:number;width:number;maxHeight:number};
export function StatusForm({id,version,status,onOptimisticStatus,totalVnd,paidVnd,showFullPaymentAction=false}:{id:string;version:number;status:OrderStatus;onOptimisticStatus?:(status:OrderStatus)=>void;totalVnd?:number;paidVnd?:number;showFullPaymentAction?:boolean}){
 const formId=useId();
 const triggerRef=useRef<HTMLButtonElement>(null);
 const menuRef=useRef<HTMLDivElement>(null);
 const submittingRef=useRef(false);
 const [open,setOpen]=useState(false);
 const [position,setPosition]=useState<Position|null>(null);
 const [selection,setSelection]=useState<{id:string;version:number;value:OrderStatus}>({id,version,value:status});
 const [state,action,pending]=useActionState(async(previous:OrderActionState,form:FormData)=>{
  onOptimisticStatus?.(form.get("status") as OrderStatus);
  const result=await changeStatus(previous,form);
  if(result.latestOrder?.id===id)onOptimisticStatus?.(result.latestOrder.status);
  return result;
 },{} as OrderActionState);
 const [fullPaymentState,fullPaymentAction,fullPaymentPending]=useActionState(markOrderFullyPaid,{} as OrderActionState);
 useEffect(()=>{if(!pending&&!fullPaymentPending)submittingRef.current=false;},[pending,fullPaymentPending]);
 const statusOrder=state.latestOrder?.id===id?state.latestOrder:null;
 const paymentOrder=fullPaymentState.latestOrder?.id===id?fullPaymentState.latestOrder:null;
 const latestOrder=statusOrder&&paymentOrder?(statusOrder.version>=paymentOrder.version?statusOrder:paymentOrder):statusOrder??paymentOrder;
 const displayedStatus=latestOrder?.status??status;
 const displayedVersion=latestOrder?.version??version;
 const displayedPaidVnd=latestOrder?.paidVnd??paidVnd;
 const displayedTotalVnd=latestOrder?.totalVnd??totalVnd;
 const selected=selection.id===id&&selection.version===displayedVersion?selection.value:displayedStatus;
 const setSelected=(value:OrderStatus)=>setSelection({id,version:displayedVersion,value});

 useEffect(()=>{
  if(!open)return;
  const closeOther=(event:Event)=>{
   if((event as CustomEvent<string>).detail!==formId)setOpen(false);
  };
  const outside=(event:PointerEvent)=>{
   const target=event.target as Node;
   if(!triggerRef.current?.contains(target)&&!menuRef.current?.contains(target))setOpen(false);
  };
  const keyboard=(event:KeyboardEvent)=>{
   if(event.key==="Escape"){setOpen(false);triggerRef.current?.focus();}
  };
  window.addEventListener(openMenuEvent,closeOther);
  document.addEventListener("pointerdown",outside);
  document.addEventListener("keydown",keyboard);
  return ()=>{
   window.removeEventListener(openMenuEvent,closeOther);
   document.removeEventListener("pointerdown",outside);
   document.removeEventListener("keydown",keyboard);
  };
 },[open,formId]);

 useLayoutEffect(()=>{
  if(!open||!menuRef.current||!triggerRef.current)return;
  const place=()=>{
   const panel=menuRef.current;
   const trigger=triggerRef.current;
   if(!panel||!trigger)return;
   const margin=8;
   const width=Math.min(288,window.innerWidth-margin*2);
   const maxHeight=Math.max(120,window.innerHeight-margin*2);
   panel.style.width=`${width}px`;
   panel.style.maxHeight=`${maxHeight}px`;
   const rect=trigger.getBoundingClientRect();
   const menu=panel.getBoundingClientRect();
   const left=rect.right+width<=window.innerWidth-margin?rect.left:rect.right-width;
   const safeLeft=Math.max(margin,Math.min(left,window.innerWidth-width-margin));
   const below=window.innerHeight-rect.bottom-margin;
   const above=rect.top-margin;
   const top=menu.height<=below||below>=above?rect.bottom+4:rect.top-menu.height-4;
   const safeTop=Math.max(margin,Math.min(top,window.innerHeight-menu.height-margin));
   setPosition({left:safeLeft,top:safeTop,width,maxHeight});
  };
  setPosition(null);
  place();
  window.addEventListener("resize",place);
  window.addEventListener("scroll",place,true);
  return ()=>{
   window.removeEventListener("resize",place);
   window.removeEventListener("scroll",place,true);
  };
 },[open,state.error]);

 const toggle=()=>{
  if(open){setOpen(false);return;}
  window.dispatchEvent(new CustomEvent(openMenuEvent,{detail:formId}));
  setOpen(true);
 };
 if(displayedStatus==="cancelled")return <div><StatusBadge status={displayedStatus}/>{state.error&&<p role="alert" className="mt-2 text-xs leading-5 text-red-800">{state.error}</p>}</div>;
 return <>
  <form id={formId} action={action} aria-busy={pending||fullPaymentPending} className="block w-full min-w-0 max-w-full space-y-2" onSubmit={event=>{if(submittingRef.current){event.preventDefault();return;}submittingRef.current=true;setOpen(false);}}>
   <input type="hidden" name="id" value={id}/><input type="hidden" name="version" value={displayedVersion}/><input type="hidden" name="status" value={selected}/>
   <button ref={triggerRef} type="button" aria-haspopup="true" aria-expanded={open} aria-controls={open?`${formId}-menu`:undefined} onClick={toggle} disabled={pending||fullPaymentPending} className="block max-w-full rounded-full text-left focus-visible:outline-2 focus-visible:outline-primary">
    <StatusBadge status={displayedStatus}/>
   </button>
   {selected!==displayedStatus&&<>
    <label className="block min-w-0 text-xs">{selected==="cancelled"?"Lý do hủy (bắt buộc)":"Ghi chú thay đổi"}<input name="reason" className="field mt-1 w-full min-w-0 max-w-full" disabled={pending||fullPaymentPending} required={selected==="cancelled"} minLength={selected==="cancelled"?3:0} maxLength={1000}/></label>
    {selected==="cancelled"&&<label className="flex min-w-0 gap-2 text-xs leading-5"><input type="checkbox" name="confirmed" required disabled={pending||fullPaymentPending}/>Tôi xác nhận hủy đơn; không tự hoàn tiền.</label>}
    {selected==="cancelled"&&<Button type="button" variant="outline" size="sm" className="w-full min-w-0 max-w-full whitespace-normal" disabled={pending||fullPaymentPending} onClick={()=>setSelected(displayedStatus)}>Bỏ hủy</Button>}
    <Button size="sm" className="w-full min-w-0 max-w-full whitespace-normal" disabled={pending||fullPaymentPending}>{pending?"Đang lưu…":selected==="cancelled"?"Xác nhận hủy":"Lưu trạng thái"}</Button>
   </>}
   {pending&&<p role="status" className="text-xs text-stone-600">Đang lưu vào hệ thống…</p>}
   {state.error&&<p role="alert" className="text-xs leading-5 text-red-800">{state.error}</p>}
   {!pending&&state.success&&<p role="status" className="text-xs text-green-800">{state.success}</p>}
   {showFullPaymentAction&&displayedTotalVnd!==undefined&&displayedPaidVnd!==undefined&&displayedPaidVnd<displayedTotalVnd&&<div className="space-y-1"><Button type="submit" size="sm" variant="outline" className="min-h-7 rounded-md px-2 py-1 text-xs" formAction={fullPaymentAction} disabled={pending||fullPaymentPending} onClick={event=>{if(!window.confirm(`Xác nhận đã nhận đủ ${formatVnd(displayedTotalVnd)}? Khoản đã thanh toán và tiền cọc sẽ được cập nhật bằng tổng đơn.`))event.preventDefault();}}>{fullPaymentPending?"Đang lưu…":"Đã nhận đủ tiền"}</Button>{fullPaymentState.error&&<p role="alert" className="text-xs text-red-800">{fullPaymentState.error}</p>}{fullPaymentState.success&&<p role="status" className="text-xs text-green-800">{fullPaymentState.success}</p>}</div>}
  </form>
  {open&&typeof document!=="undefined"&&createPortal(
   <div ref={menuRef} id={`${formId}-menu`} role="group" aria-label="Thay đổi trạng thái đơn hàng" className="fixed z-[100] overflow-y-auto rounded-xl border border-stone-200 bg-white p-2 shadow-xl" style={{left:position?.left??0,top:position?.top??0,width:position?.width??288,maxHeight:position?.maxHeight??"calc(100dvh - 1rem)",visibility:position?"visible":"hidden"}}>
    {statuses.map(option=><button key={option} type="button" disabled={pending||fullPaymentPending||option===displayedStatus} onClick={()=>{setSelected(option);setOpen(false);}} className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-stone-100 focus-visible:bg-stone-100 focus-visible:outline-none disabled:cursor-default disabled:font-semibold disabled:text-stone-500">{statusLabels[option]}</button>)}
    <div className="my-1 border-t border-stone-100"/>
    <button type="button" disabled={pending||fullPaymentPending} onClick={()=>{setSelected("cancelled");setOpen(false);}} className="block w-full rounded-lg px-3 py-2 text-left text-sm text-red-800 hover:bg-red-50 focus-visible:bg-red-50 focus-visible:outline-none">Hủy đơn</button>
   </div>,document.body
  )}
 </>;
}
