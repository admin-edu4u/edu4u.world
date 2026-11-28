"use client";

import { useState } from "react";
import { AdminRichTextEditor } from "./AdminRichTextEditor";

export function BlogBodyEditor({ defaultValue = "" }: { defaultValue?: string }) {
  const [value, setValue] = useState(defaultValue);
  return <AdminRichTextEditor id="blog-body" name="b_content" value={value} onChange={setValue} />;
}
