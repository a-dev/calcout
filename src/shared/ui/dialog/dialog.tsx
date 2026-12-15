import { Dialog as DialogPrimitive } from "@base-ui/react";

import { DialogRoot } from "./dialog.parts";

export const Dialog = Object.assign(DialogRoot, {
  Trigger: DialogPrimitive.Trigger,
  Close: DialogPrimitive.Close,
  Title: DialogPrimitive.Title,
  createHandle: DialogPrimitive.createHandle,
});
