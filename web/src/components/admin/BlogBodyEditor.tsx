"use client";

import { useState } from "react";
import { AdminRichTextEditor } from "./AdminRichTextEditor";

export function BlogBodyEditor({
  defaultValue = "",
  name = "b_content",
  id = "blog-body",
}: {
  defaultValue?: string;
  name?: string;
  id?: string;
}) {
  const [value, setValue] = useState(defaultValue);
  return <AdminRichTextEditor id={id} name={name} value={value} onChange={setValue} />;
}
