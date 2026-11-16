// Retired endpoints deliberately never access D1 or issue assignment cookies.
export async function handleStudents(request){
  return Response.json(request.method==='GET'?{enabled:false,occupied:[],mine:null}:{error:'종료된 기능입니다.'},{status:request.method==='GET'?200:410,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
}
// Legacy lesson URLs remain valid; student/seat query values have no effect.
export async function studentLessonRedirect(){return null}
