import { Description, Input, Label, TextField } from "@heroui/react";

export default function Field({ label, value, onChange, hint, type = "text", placeholder }) {
  return (
    <TextField className="w-full" type={type} value={value} onChange={onChange}>
      <Label>{label}</Label>
      <Input placeholder={placeholder} variant="secondary" />
      {hint && <Description>{hint}</Description>}
    </TextField>
  );
}
