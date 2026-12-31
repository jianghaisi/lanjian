/** “如何生成”选择框的一个选项。 */
export type ChoiceOption<V extends string = string> = {
  value: V
  label: string
  variant?: 'primary' | 'secondary' | 'danger'
  testId?: string
  autofocus?: boolean
}
