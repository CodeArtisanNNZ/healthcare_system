import { requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import { ActionForm } from "@/components/action-form";
import { updateLab } from "@/app/lab-tests/request/actions";
export default async function AdminLabBookings(){
 await requireUser("admin");const db=await supabase();
 const {data,error}=await db.from("lab_booking_requests").select("id,patient_id,preferred_date,status,lab_tests(test_name,laboratory_name)").order("created_at",{ascending:false}).limit(100);
 if(error)throw new Error("Unable to load requests.");
 return <><h1>Lab booking requests</h1>{(data||[]).map(r=><article className="card" key={r.id}><p>{JSON.stringify(r.lab_tests)}</p><p>Patient: {r.patient_id}</p><p>{r.preferred_date} · {r.status}</p>{r.status==="Requested"&&<ActionForm action={updateLab} label="Update request"><input type="hidden" name="id" value={r.id}/><label>Status<select name="status"><option>Confirmed</option><option>Declined</option></select></label></ActionForm>}</article>)}{!data?.length&&<p>No requests.</p>}</>;
}
