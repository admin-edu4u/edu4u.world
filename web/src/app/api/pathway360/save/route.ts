import { NextResponse } from "next/server";
import { requireMemberUserId } from "@/lib/member/requireMember";
import { createServiceClient } from "@/lib/supabase/server";
import { savePathwayToUser, type PathwaySavePayload } from "@/lib/pathwaySave";

function numberArray(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is number => typeof item === "number" && Number.isFinite(item));
}

export async function POST(request: Request) {
  const userId = await requireMemberUserId();
  if (!userId) {
    return NextResponse.json({ status: false, msg: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as Partial<PathwaySavePayload>;
    const characters = Array.isArray(body.characters)
      ? body.characters
          .map((card) => ({
            id: Number((card as { id?: unknown })?.id),
            percentage: Number((card as { percentage?: unknown })?.percentage),
          }))
          .filter((card) => Number.isFinite(card.id) && card.id > 0)
      : [];
    const subjects = Array.isArray(body.subjects)
      ? body.subjects
          .map((subject) => ({
            id: Number((subject as { id?: unknown })?.id),
            gradeId: Number((subject as { gradeId?: unknown })?.gradeId) || null,
          }))
          .filter((subject) => Number.isFinite(subject.id) && subject.id > 0)
      : [];

    const payload: PathwaySavePayload = {
      describe: numberArray(body.describe),
      interest: numberArray(body.interest),
      characters,
      gender: typeof body.gender === "number" ? body.gender : undefined,
      phone: typeof body.phone === "string" ? body.phone : undefined,
      dobDay: body.dobDay as string | number | undefined,
      dobMonth: body.dobMonth as string | number | undefined,
      dobYear: body.dobYear as string | number | undefined,
      malaysian: typeof body.malaysian === "number" ? body.malaysian : undefined,
      academic: typeof body.academic === "number" ? body.academic : undefined,
      levelId: typeof body.levelId === "number" ? body.levelId : undefined,
      schoolName: typeof body.schoolName === "string" ? body.schoolName : undefined,
      stream: typeof body.stream === "number" ? body.stream : undefined,
      resultType: typeof body.resultType === "number" ? body.resultType : undefined,
      subjects,
      cgpa: typeof body.cgpa === "number" ? body.cgpa : undefined,
      income: typeof body.income === "number" ? body.income : undefined,
      budget: typeof body.budget === "number" ? body.budget : undefined,
      bumi: typeof body.bumi === "number" ? body.bumi : undefined,
      studyLevel: typeof body.studyLevel === "number" ? body.studyLevel : undefined,
      joiningDate: typeof body.joiningDate === "number" ? body.joiningDate : undefined,
      studyPlan: typeof body.studyPlan === "number" ? body.studyPlan : undefined,
      states: numberArray(body.states),
      country: typeof body.country === "number" ? body.country : undefined,
      uniType: typeof body.uniType === "number" ? body.uniType : undefined,
      regUni: typeof body.regUni === "number" ? body.regUni : undefined,
      uniRegName: typeof body.uniRegName === "string" ? body.uniRegName : undefined,
      preferredCourseId: typeof body.preferredCourseId === "number" ? body.preferredCourseId : undefined,
    };

    const supabase = createServiceClient();
    const result = await savePathwayToUser(supabase, userId, payload);
    if (!result.status) {
      return NextResponse.json(result, { status: result.msg === "errSystem" ? 500 : 400 });
    }
    return NextResponse.json({ status: true });
  } catch (error) {
    console.error("[pathway360/save]", error);
    return NextResponse.json({ status: false, msg: "errSystem" }, { status: 500 });
  }
}
