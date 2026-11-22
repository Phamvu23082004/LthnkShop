"use client";
import { useOptimistic } from "react";
import { NavigationLink as Link } from "@/components/navigation-link";
import { StatusForm } from "@/components/orders/status-form";
import { StatusBadge } from "@/components/orders/status-badge";
import { OrderItemsSummary } from "@/components/orders/order-items-summary";
import { statusPresentation } from "@/features/orders/presentation";
import type { Order } from "@/features/orders/domain";
import { formatVnd,formatDate } from "@/lib/format";
export function OrderRow({order:o,canWrite}:{order:Order;canWrite:boolean}){
 const [displayStatus,updateStatus]=useOptimistic(o.status);
 const saving=displayStatus!==o.status;
 const tone=statusPresentation[displayStatus]??statusPresentation.preparing;
 return <tr aria-busy={saving} className={"border-t border-stone-100 align-top transition-colors "+tone.row}>
 <td className="px-2 py-3"><p className="max-w-48 break-words font-medium">{o.customer_name}</p><p className="mt-2 text-xs text-stone-500">{o.phone||"Chưa có SĐT"}</p>{o.buyer_link&&<a href={o.buyer_link} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-xs font-medium text-primary underline">Mở link</a>}</td>
 <td className="min-w-0 px-2 py-3 text-xs"><OrderItemsSummary items={o.order_items}/></td>
 <td className="px-2 py-3 text-center"><p>{o.sales_platform==="tiktok"?"TikTok":o.sales_platform==="instagram"?"Instagram":"—"}</p>{o.due_on?<p className="mt-2 text-xs font-bold text-amber-800">{formatDate(o.due_on+"T12:00:00+07:00")}</p>:<p className="mt-2 text-xs text-stone-500">Chưa hẹn</p>}</td>
 <td className="px-2 py-3 text-center">{o.notes?<p className="break-words text-xs font-semibold leading-relaxed text-amber-800">{o.notes}</p>:<span className="text-stone-400">—</span>}</td>
 <td className="whitespace-nowrap px-2 py-3 text-center font-medium">{formatVnd(o.total_vnd)}</td>
 <td className="whitespace-nowrap px-2 py-3 text-center"><p>{formatVnd(o.paid_vnd)}</p><p className="mt-2 text-xs text-stone-600">Còn {formatVnd(o.remaining_vnd)}</p></td>
 <td className="min-w-0 px-2 py-3 text-center [&_form>button]:mx-auto">{canWrite?<StatusForm key={o.version} id={o.id} version={o.version} status={o.status} onOptimisticStatus={updateStatus} totalVnd={o.total_vnd} paidVnd={o.paid_vnd} showFullPaymentAction/>:<StatusBadge status={displayStatus}/>}</td>
 <td className="px-2 py-3"><Link className="whitespace-nowrap text-xs underline" href={"/orders/"+o.id}>Chi tiết</Link>{canWrite&&o.status!=="cancelled"&&<Link className="mt-3 block text-xs underline" href={"/orders/"+o.id+"/edit"}>Chỉnh sửa</Link>}</td>
 </tr>;
}
