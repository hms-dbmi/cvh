import Button, { type ButtonProps } from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import type { MenuItemProps } from "@mui/material/MenuItem";
import {
  type FormEvent,
  type PropsWithChildren,
  type ReactNode,
  useCallback,
  useEffect,
} from "react";
import DialogHeader from "./DialogHeader";

interface DialogText {
  button: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  cancelButton?: ReactNode;
  submitButton?: ReactNode;
}

interface CoreFormDialogProps {
  onClose?: () => void;
  onOpen?: () => void;
  setOpen: (o: boolean) => void;
  open: boolean;
  text: DialogText;
  actionButtons?: ReactNode;
}

type ActionProps =
  | {
      isButton?: true;
      isMenuItem?: false;
      buttonProps?: Partial<ButtonProps>;
      menuItemProps?: undefined;
    }
  | {
      isButton?: false;
      isMenuItem?: true;
      menuItemProps?: Partial<MenuItemProps>;
      buttonProps?: undefined;
    };

type DialogProps =
  | (CoreFormDialogProps & {
      onSubmit?: (event: React.FormEvent) => void;
      isForm?: true;
    } & ActionProps)
  | (CoreFormDialogProps & {
      isForm: false;
      onSubmit?: undefined;
    } & ActionProps);

export default function DialogButtonCopy({
  text,
  onSubmit,
  onClose,
  open,
  setOpen,
  onOpen,
  children,
  actionButtons,
  isForm = true,
}: PropsWithChildren<DialogProps>) {
  const handleClose = useCallback(() => {
    setOpen(false);
    if (onClose) {
      onClose();
    }
  }, [setOpen, onClose]);

  const submit = useCallback(
    (e: FormEvent) => {
      if (onSubmit) {
        e?.preventDefault();
        onSubmit(e);
        handleClose();
      }
    },
    [onSubmit, handleClose],
  );

  useEffect(() => {
    if (open && onOpen) {
      onOpen();
    }
  }, [open, onOpen]);

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      slotProps={
        isForm
          ? {
              paper: {
                component: "form",
                onSubmit: submit,
              },
            }
          : {}
      }
      fullWidth
      maxWidth="md"
    >
      <DialogHeader onClose={handleClose}>{text.title}</DialogHeader>
      <DialogContent sx={{ p: 2 }}>
        {text.description && (
          <DialogContentText>{text.description}</DialogContentText>
        )}
        {children}
      </DialogContent>
      <DialogActions>
        <Button onClick={handleClose}>{text.cancelButton ?? "Cancel"}</Button>
        {actionButtons && actionButtons}
        {isForm && !actionButtons && (
          <Button variant="contained" type="submit">
            {text.submitButton ?? "Submit"}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
