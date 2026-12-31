<script setup lang="ts">
import { computed, type Component } from 'vue'
import {
  AlertTriangle,
  ArrowDownUp,
  ArrowRight,
  Bell,
  BellOff,
  Blocks,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ChevronsDownUp,
  CircleX,
  Columns2,
  Compass,
  Copy,
  Cpu,
  Database,
  Download,
  FileCode2,
  FileText,
  Folder,
  FolderOpen,
  FolderTree,
  Globe,
  History,
  Info,
  Layers,
  Library,
  Lightbulb,
  Loader2,
  Lock,
  Map as MapIcon,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  PanelBottom,
  PanelLeft,
  PanelRight,
  PanelRightOpen,
  Pencil,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
  Upload,
  Users,
  Volume2,
  VolumeX,
  WandSparkles,
  X,
  Zap
} from '@lucide/vue'

const props = withDefaults(
  defineProps<{
    name: string
    size?: number
    strokeWidth?: number
  }>(),
  {
    size: 16,
    strokeWidth: 1.65
  }
)

const iconMap: Record<string, Component> = {
  files: FolderTree,
  folder: Folder,
  'folder-open': FolderOpen,
  'file-md': FileText,
  'file-code': FileCode2,
  search: Search,
  chronicle: Compass,
  review: ShieldCheck,
  plugins: Blocks,
  'ai-chat': Sparkles,
  library: BookOpen,
  shelf: Library,
  settings: Settings,
  'panel-left': PanelLeft,
  'panel-bottom': PanelBottom,
  'panel-right': PanelRight,
  'split-right': Columns2,
  'dock-right': PanelRightOpen,
  'expand-tab': Maximize2,
  maximize: Maximize2,
  minimize: Minimize2,
  plus: Plus,
  history: History,
  trash: Trash2,
  download: Download,
  upload: Upload,
  transfer: ArrowDownUp,
  database: Database,
  layers: Layers,
  map: MapIcon,
  users: Users,
  globe: Globe,
  zap: Zap,
  lightbulb: Lightbulb,
  'chevron-right': ChevronRight,
  'chevron-down': ChevronDown,
  'chevron-up': ChevronUp,
  'collapse-all': ChevronsDownUp,
  edit: Pencil,
  close: X,
  check: Check,
  'check-circle': CheckCircle2,
  'x-circle': CircleX,
  info: Info,
  lock: Lock,
  bell: Bell,
  'bell-off': BellOff,
  command: Terminal,
  loader: Loader2,
  alert: AlertTriangle,
  refresh: RefreshCw,
  'arrow-right': ArrowRight,
  wand: WandSparkles,
  mic: Mic,
  'mic-off': MicOff,
  volume: Volume2,
  'volume-off': VolumeX,
  copy: Copy,
  radio: Radio,
  cpu: Cpu
}

const resolvedIcon = computed(() => iconMap[props.name] ?? FileText)
</script>

<template>
  <component
    :is="resolvedIcon"
    class="vsc-vector-icon"
    :class="{ 'is-spinning': name === 'loader' }"
    :size="size"
    :stroke-width="strokeWidth"
    aria-hidden="true"
  />
</template>
