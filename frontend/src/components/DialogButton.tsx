import Button, { type ButtonProps } from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import MenuItem, { type MenuItemProps } from "@mui/material/MenuItem";
import { type Theme, ThemeProvider } from "@mui/material/styles";
import {
  type FormEvent,
  type PropsWithChildren,
  type ReactNode,
  useCallback,
} from "react";

interface DialogText {
  button: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  cancelButton?: ReactNode;
  submitButton?: ReactNode;
}

interface CoreFormDialogProps {
  open: boolean;
  setOpen: React.Dispatch<React.SetStateAction<boolean>>;
  onClose?: () => void;
  onOpen?: () => void;
  text: DialogText;
  actionButtons?: ReactNode;
  closeButtonProps?: Partial<ButtonProps>;
  // Fill the window, for content that needs more room than "md".
  fullScreen?: boolean;
  // Keep the dialog open on Escape, for content that uses Escape itself.
  disableEscapeKeyDown?: boolean;
  // A theme for the dialog only; the button that opens it keeps the page's.
  dialogTheme?: Theme;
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

// Callers' sx adds to this rather than replacing it.
const sharedButtonSx = { padding: "12px 16px", borderRadius: "8px" };

export default function DialogButton({
  open,
  setOpen,
  text,
  onSubmit,
  onClose,
  onOpen,
  closeButtonProps,
  fullScreen = false,
  disableEscapeKeyDown = false,
  dialogTheme,
  buttonProps,
  menuItemProps,
  children,
  actionButtons,
  isForm = true,
  isButton = true,
  isMenuItem = false,
}: PropsWithChildren<DialogProps>) {
  const handleClickOpen = useCallback(() => {
    if (onOpen) {
      // onOpen();
    }
    setOpen(true);
  }, [setOpen, onOpen]);

  const handleClose = useCallback(() => {
    if (onClose) {
      onClose();
    }
    setOpen(false);
  }, [setOpen, onClose]);

  const submit = useCallback(
    (e: FormEvent) => {
      if (onSubmit) {
        onSubmit(e);
      }
    },
    [onSubmit],
  );

  const dialog = (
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
      fullScreen={fullScreen}
      disableEscapeKeyDown={disableEscapeKeyDown}
      sx={{
        ".MuiDialog-paper": {
          padding: 2,
        },
      }}
    >
      <DialogTitle>{text.title}</DialogTitle>
      <DialogContent>
        {text.description && (
          <DialogContentText>{text.description}</DialogContentText>
        )}
        {children}
      </DialogContent>
      {/* The library theme rules off the actions; out to the paper's edges,
          past its padding, so the rule spans the dialog. */}
      <DialogActions sx={dialogTheme ? { mx: -2, mb: -2 } : undefined}>
        {isForm ? (
          <Button
            onClick={handleClose}
            {...closeButtonProps}
            sx={[sharedButtonSx, closeButtonProps?.sx ?? {}].flat()}
          >
            {text.cancelButton ?? "Cancel"}
          </Button>
        ) : (
          <Button
            variant="contained"
            onClick={handleClose}
            {...closeButtonProps}
            sx={[sharedButtonSx, closeButtonProps?.sx ?? {}].flat()}
          >
            Done
          </Button>
        )}
        {actionButtons && actionButtons}
        {isForm && !actionButtons && (
          <Button variant="contained" type="submit" sx={sharedButtonSx}>
            {text.submitButton ?? "Submit"}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );

  return (
    <>
      {isButton && (
        <Button variant="outlined" onClick={handleClickOpen} {...buttonProps}>
          {text.button}
        </Button>
      )}
      {isMenuItem && (
        <MenuItem onClick={handleClickOpen} {...menuItemProps}>
          {text.button}
        </MenuItem>
      )}
      {dialogTheme ? (
        <ThemeProvider theme={dialogTheme}>{dialog}</ThemeProvider>
      ) : (
        dialog
      )}
    </>
  );
}
