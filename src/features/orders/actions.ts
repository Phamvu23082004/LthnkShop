"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";


import { createClient } from "@/lib/supabase/server";
import { completedPaymentSchema,orderSchema,statusSchema } from "./schema";
import type { OrderStatus } from "./domain";
export type OrderActionState={error?:string;success?:string;conflict?:boolean;latestOrder?:{id:string;version:number;status:OrderStatus;paidVnd:number;totalVnd:number}};
function rpcError(code?:string){
 if(code==="40001")return "Đơn đã được thay đổi ở nơi khác. Tải lại trang trước khi lưu.";
 if(code==="57P01")return "Kết nối cơ sở dữ liệu vừa bị ngắt. Hãy kiểm tra trạng thái đơn hàng trước khi thao tác lại.";
 if(code==="42501")return "Bạn không còn quyền thay đổi đơn hàng.";
 if(code==="23514")return "Dữ liệu tiền không hợp lệ hoặc đơn đã hủy, không thể thực hiện thay đổi.";
 if(code==="PGRST202"||code==="PGRST205")return "Database chưa có chức năng đơn hàng. Cần chạy migration 202610310002_orders.sql.";
 return "Không thể lưu đơn. Kiểm tra dữ liệu/kết nối rồi thử lại.";
}
// RPCs enforce active account and both order permissions atomically in PostgreSQL.
async function mutationClient(){const client=await createClient();const {data,error}=await client.auth.getUser();if(error||!data.user)redirect("/login");return client;}
export async function saveOrder(_:OrderActionState,form:FormData):Promise<OrderActionState>{
 const client=await mutationClient();let items:unknown;
 try{items=JSON.parse(String(form.get("items")??""));}catch{return {error:"Danh sách sản phẩm không hợp lệ."};}
 const input=orderSchema.safeParse({
 request_id:form.get("request_id"),ordered_on:form.get("ordered_on")||null,customer_name:form.get("customer_name"),
 phone:form.get("phone"),address:form.get("address"),sales_platform:form.get("sales_platform")??"",buyer_link:form.get("buyer_link")??"",
 shipping_vnd:Number(form.get("shipping_vnd"))*1000,discount_vnd:Number(form.get("discount_vnd"))*1000,
 deposit_vnd:Number(form.get("deposit_vnd"))*1000,
 due_on:form.get("due_on")||null,notes:form.get("notes")||"",items
 });
 if(!input.success)return {error:input.error.issues[0]?.message==="Invalid input"?"Kiểm tra lại dữ liệu bắt buộc.":("Thông tin đơn chưa hợp lệ. "+input.error.issues[0]?.message)};
 const id=String(form.get("id")??"");const version=Number(form.get("version"));
 if(id&&(!z.uuid().safeParse(id).success||!Number.isInteger(version)||version<1))return {error:"Phiên bản đơn không hợp lệ."};
 const {data,error}=await client.rpc("save_order",{payload:{...input.data,paid_vnd:input.data.deposit_vnd},target_id:id||null,expected_version:id?version:null});
 if(error)return {error:rpcError(error.code)};
 revalidatePath("/orders");if(id)revalidatePath("/orders/"+id);
 redirect("/orders/"+data);
}
export async function updateCompletedPayment(_:OrderActionState,form:FormData):Promise<OrderActionState>{
 const client=await mutationClient();
 const input=completedPaymentSchema.safeParse({id:form.get("id"),version:Number(form.get("version")),paid_vnd:Number(form.get("paid_vnd"))*1000});
 if(!input.success)return {error:"Số tiền thanh toán không hợp lệ."};
 const {data,error}=await client.rpc("update_completed_order_payment",{target_id:input.data.id,expected_version:input.data.version,actual_paid_vnd:input.data.paid_vnd}).retry(false);
 if(error)return error.code==="40001"?orderConflictState(client,input.data.id):{error:rpcError(error.code)};
 if(data&&typeof data==="object"&&data.conflict===true)return orderConflictState(client,input.data.id);
 if(data!==null&&typeof data!=="object")return {error:"Không đọc được kết quả cập nhật thanh toán. Hãy kiểm tra lại đơn hàng."};
 revalidatePath("/orders");revalidatePath("/orders/"+input.data.id);
 return {success:"Đã cập nhật số tiền khách thanh toán."};
}
export async function markOrderFullyPaid(_:OrderActionState,form:FormData):Promise<OrderActionState>{
 const client=await mutationClient();
 const id=String(form.get("id")??"");const version=Number(form.get("version"));
 if(!z.uuid().safeParse(id).success||!Number.isInteger(version)||version<1)return {error:"Thông tin đơn hàng không hợp lệ."};
 const {data,error}=await client.rpc("mark_order_fully_paid",{target_id:id,expected_version:version}).retry(false);
 if(error)return error.code==="40001"?orderConflictState(client,id):{error:rpcError(error.code)};
 if(data&&typeof data==="object"&&data.conflict===true)return orderConflictState(client,id);
 if(data!==null&&typeof data!=="object")return {error:"Không đọc được kết quả nhận đủ tiền. Hãy kiểm tra lại đơn hàng."};
 revalidatePath("/orders");revalidatePath("/orders/"+id);
 return {success:"Đã cập nhật trạng thái nhận đủ tiền."};
}
async function orderConflictState(client:Awaited<ReturnType<typeof mutationClient>>,id:string):Promise<OrderActionState>{
 const {data:current,error:readError}=await client.from("orders").select("id,version,status,paid_vnd,total_vnd").eq("id",id).maybeSingle().retry(false);
 if(readError||!current)return {error:"Không đồng bộ được đơn hàng vừa thay đổi. Hãy tải lại dữ liệu đơn trước khi thao tác tiếp.",conflict:true};
 revalidatePath("/orders");revalidatePath("/orders/"+id);
 return {error:"Đơn hàng vừa được cập nhật ở một tab khác. Dữ liệu đã được đồng bộ lại, vui lòng kiểm tra trạng thái mới nhất.",conflict:true,latestOrder:{id:current.id,version:current.version,status:current.status as OrderStatus,paidVnd:Number(current.paid_vnd),totalVnd:Number(current.total_vnd)}};
}
export async function changeStatus(_:OrderActionState,form:FormData):Promise<OrderActionState>{
 const client=await mutationClient();
 const input=statusSchema.safeParse({id:form.get("id"),version:Number(form.get("version")),status:form.get("status"),reason:form.get("reason")||"",confirmed:form.get("confirmed")==="on"});
 if(!input.success)return {error:input.error.issues[0]?.message||"Trạng thái không hợp lệ."};
 const {data,error}=await client.rpc("change_order_status",{target_id:input.data.id,expected_version:input.data.version,next_status:input.data.status,change_reason:input.data.reason}).retry(false);
 if(error)return error.code==="40001"?orderConflictState(client,input.data.id):{error:rpcError(error.code)};
 if(data&&typeof data==="object"&&data.conflict===true)return orderConflictState(client,input.data.id);
 // The legacy RPC returns void; accepting null keeps app and database deploys reversible.
 if(data!==null&&typeof data!=="object")return {error:"Không đọc được kết quả cập nhật trạng thái. Hãy kiểm tra lại đơn hàng."};
 revalidatePath("/orders");revalidatePath("/orders/"+input.data.id);
 return {};
}
