import { PlusCircleIcon } from "@phosphor-icons/react";
import type { Meta, StoryObj } from "@storybook/react-vite";

import { Button } from "./button";

const meta = {
  title: "UI / Button",
  component: Button,
  parameters: {
    layout: "centered",
  },
  tags: ["autodocs"],
  argTypes: {
    variant: {
      control: "select",
      options: ["primary", "secondary", "outline", "destructive", "ghost"],
    },
    size: {
      control: "select",
      options: ["s", "m", "icon-s"],
    },
    disabled: { control: "boolean" },
  },
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Primary: Story = {
  args: {
    variant: "primary",
    size: "m",
    children: "New Sheet",
  },
};

export const Secondary: Story = {
  args: {
    variant: "secondary",
    size: "m",
    children: "Close About",
  },
};

export const Outline: Story = {
  args: {
    variant: "outline",
    size: "m",
    children: "Copy current Result",
  },
};

export const Destructive: Story = {
  args: {
    variant: "destructive",
    size: "m",
    children: "Delete Sheet",
  },
};

export const Ghost: Story = {
  args: {
    variant: "ghost",
    size: "m",
    children: "Export Library",
  },
};

export const Small: Story = {
  name: "Size — s",
  args: {
    variant: "primary",
    size: "s",
    children: "New Sheet",
  },
};

export const Icon: Story = {
  name: "Size — icon-s",
  args: {
    variant: "ghost",
    size: "icon-s",
    "aria-label": "Duplicate",
    children: <PlusCircleIcon size={16} aria-hidden="true" />,
  },
};

export const Disabled: Story = {
  args: {
    variant: "outline",
    size: "m",
    disabled: true,
    children: "Copy current Result",
  },
};
