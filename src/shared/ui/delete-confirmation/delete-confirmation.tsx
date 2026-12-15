import type { ReactElement } from "react";

import { Button } from "../button";
import { Dialog } from "../dialog";

type DeleteConfirmationProps = {
  title: string;
  onCancel: () => void;
  onConfirm: () => void;
};

export function DeleteConfirmation({
  title,
  onCancel,
  onConfirm,
}: DeleteConfirmationProps): ReactElement {
  return (
    <Dialog
      open
      dismissible={false}
      showCloseButton={false}
      title={`Delete ${title}?`}
      description="This cannot be undone. Calcout has no Trash."
      onOpenChange={(value) => {
        if (!value) onCancel();
      }}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={onConfirm}>
            Delete
          </Button>
        </>
      }
    />
  );
}
