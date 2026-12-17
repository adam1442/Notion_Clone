/** XAML fixtures for the demo workspace (also used by `#/dev/xaml`). Persian strings and RTL examples on purpose. */
export const APP_XAML = String.raw`<Application x:Class="SampleApp.App"
             xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
             xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
             StartupUri="Views/MainWindow.xaml"
             ShutdownMode="OnLastWindowClose">
    <Application.Resources>
        <ResourceDictionary>
            <ResourceDictionary.MergedDictionaries>
                <ResourceDictionary Source="Resources/Styles.xaml" />
            </ResourceDictionary.MergedDictionaries>
        </ResourceDictionary>
    </Application.Resources>
</Application>
`;

export const STYLES_XAML = String.raw`<ResourceDictionary xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
                    xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
                    xmlns:sys="clr-namespace:System;assembly=mscorlib">

    <SolidColorBrush x:Key="AccentBrush" Color="#FF3574F0" />
    <SolidColorBrush x:Key="SurfaceBrush" Color="#FF2B2D30" />
    <LinearGradientBrush x:Key="HeaderBrush" StartPoint="0,0" EndPoint="1,1">
        <GradientStop Color="#FF3574F0" Offset="0" />
        <GradientStop Color="#FF2A5BC0" Offset="1" />
    </LinearGradientBrush>
    <sys:Double x:Key="BaseFontSize">14</sys:Double>
    <Thickness x:Key="PagePadding">12</Thickness>
    <FontFamily x:Key="UiFont">Segoe UI, Vazirmatn</FontFamily>

    <Style x:Key="TitleText" TargetType="TextBlock">
        <Setter Property="FontSize" Value="20" />
        <Setter Property="FontWeight" Value="SemiBold" />
        <Setter Property="Foreground" Value="{StaticResource AccentBrush}" />
        <Setter Property="TextWrapping" Value="Wrap" />
    </Style>

    <Style TargetType="Button">
        <Setter Property="Padding" Value="12,4" />
        <Setter Property="Margin" Value="0,0,8,0" />
        <Setter Property="Cursor" Value="Hand" />
        <Setter Property="Template">
            <Setter.Value>
                <ControlTemplate TargetType="Button">
                    <Border x:Name="Bd" Background="{TemplateBinding Background}" BorderBrush="{TemplateBinding BorderBrush}"
                            BorderThickness="{TemplateBinding BorderThickness}" CornerRadius="4" Padding="{TemplateBinding Padding}">
                        <ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center" />
                    </Border>
                    <ControlTemplate.Triggers>
                        <Trigger Property="IsMouseOver" Value="True">
                            <Setter TargetName="Bd" Property="Opacity" Value="0.85" />
                        </Trigger>
                        <Trigger Property="IsEnabled" Value="False">
                            <Setter TargetName="Bd" Property="Opacity" Value="0.4" />
                        </Trigger>
                    </ControlTemplate.Triggers>
                </ControlTemplate>
            </Setter.Value>
        </Setter>
    </Style>

    <Style x:Key="RtlTextBox" TargetType="TextBox" BasedOn="{StaticResource {x:Type TextBox}}">
        <Setter Property="FlowDirection" Value="RightToLeft" />
        <Setter Property="HorizontalContentAlignment" Value="Right" />
        <Setter Property="ToolTip" Value="متن فارسی را اینجا بنویسید" />
    </Style>

    <DataTemplate x:Key="PersonItem">
        <StackPanel Orientation="Horizontal" Margin="2">
            <TextBlock Text="{Binding Name}" FontWeight="Bold" />
            <TextBlock Text="{Binding Age, StringFormat=' ({0})'}" Opacity="0.7" />
        </StackPanel>
    </DataTemplate>
</ResourceDictionary>
`;

export const MAIN_WINDOW_XAML = String.raw`<Window x:Class="SampleApp.Views.MainWindow"
        xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        xmlns:d="http://schemas.microsoft.com/expression/blend/2008"
        xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"
        xmlns:local="clr-namespace:SampleApp.Views"
        mc:Ignorable="d"
        d:DataContext="{d:DesignInstance Type=local:MainViewModel}"
        Title="نمونه برنامه — Sample" Height="520" Width="860"
        FlowDirection="RightToLeft" WindowStartupLocation="CenterScreen"
        Loaded="OnLoaded">
    <Window.Resources>
        <ResourceDictionary>
            <ResourceDictionary.MergedDictionaries>
                <ResourceDictionary Source="../Resources/Styles.xaml" />
            </ResourceDictionary.MergedDictionaries>
            <Storyboard x:Key="FadeIn">
                <DoubleAnimation Storyboard.TargetProperty="Opacity" From="0" To="1" Duration="0:0:0.3" />
            </Storyboard>
        </ResourceDictionary>
    </Window.Resources>
    <Window.InputBindings>
        <KeyBinding Key="S" Modifiers="Control" Command="{Binding SaveCommand}" />
    </Window.InputBindings>
    <Window.Triggers>
        <EventTrigger RoutedEvent="Loaded">
            <BeginStoryboard Storyboard="{StaticResource FadeIn}" />
        </EventTrigger>
    </Window.Triggers>
    <DockPanel>
        <Menu DockPanel.Dock="Top">
            <MenuItem Header="_فایل">
                <MenuItem Header="_ذخیره" InputGestureText="Ctrl+S" Command="{Binding SaveCommand}" />
                <Separator />
                <MenuItem Header="_خروج" Click="OnExit" />
            </MenuItem>
            <MenuItem Header="_راهنما" />
        </Menu>
        <StatusBar DockPanel.Dock="Bottom">
            <StatusBarItem Content="آماده" />
            <StatusBarItem HorizontalAlignment="Right">
                <ProgressBar Width="120" Height="8" Minimum="0" Maximum="100" Value="40" />
            </StatusBarItem>
        </StatusBar>
        <Grid Margin="{StaticResource PagePadding}">
            <Grid.RowDefinitions>
                <RowDefinition Height="Auto" />
                <RowDefinition Height="*" />
                <RowDefinition Height="Auto" />
            </Grid.RowDefinitions>
            <Grid.ColumnDefinitions>
                <ColumnDefinition Width="2*" />
                <ColumnDefinition Width="3*" />
            </Grid.ColumnDefinitions>

            <TextBlock Grid.Row="0" Grid.ColumnSpan="2" Style="{StaticResource TitleText}"
                       Text="فهرست افراد" Margin="0,0,0,8" />

            <ListView x:Name="PeopleList" Grid.Row="1" Grid.Column="0" ItemsSource="{Binding People}"
                      SelectedItem="{Binding Selected, Mode=TwoWay}" ScrollViewer.VerticalScrollBarVisibility="Auto">
                <ListView.View>
                    <GridView>
                        <GridViewColumn Header="نام" DisplayMemberBinding="{Binding Name}" Width="140" />
                        <GridViewColumn Header="سن" DisplayMemberBinding="{Binding Age}" Width="60" />
                    </GridView>
                </ListView.View>
            </ListView>

            <TabControl Grid.Row="1" Grid.Column="1" Margin="8,0,0,0">
                <TabItem Header="جزئیات">
                    <StackPanel Margin="8">
                        <Label Content="_نام:" Target="{Binding ElementName=NameBox}" />
                        <TextBox x:Name="NameBox" Style="{StaticResource RtlTextBox}"
                                 Text="{Binding Selected.Name, UpdateSourceTrigger=PropertyChanged}" ToolTipService.ShowDuration="5000" />
                        <CheckBox Content="فعال" IsChecked="{Binding Selected.IsActive}" Margin="0,8,0,0" />
                        <ComboBox SelectedIndex="0" Margin="0,8,0,0">
                            <ComboBoxItem Content="ساده" />
                            <ComboBoxItem Content="پیشرفته" />
                        </ComboBox>
                        <Expander Header="بیشتر" IsExpanded="False" Margin="0,8,0,0">
                            <TextBlock TextWrapping="Wrap">متن <Run Text="فارسی" FontWeight="Bold" /> با نیم‌فاصله: می‌خواهم، خانه‌ها.<LineBreak />
                                <Hyperlink NavigateUri="https://example.com" RequestNavigate="OnNavigate">پیوند</Hyperlink></TextBlock>
                        </Expander>
                    </StackPanel>
                </TabItem>
                <TabItem Header="جدول">
                    <DataGrid ItemsSource="{Binding People}" AutoGenerateColumns="False" IsReadOnly="True" GridLinesVisibility="Horizontal">
                        <DataGrid.Columns>
                            <DataGridTextColumn Header="نام" Binding="{Binding Name}" Width="*" />
                            <DataGridCheckBoxColumn Header="فعال" Binding="{Binding IsActive}" />
                        </DataGrid.Columns>
                    </DataGrid>
                </TabItem>
            </TabControl>

            <StackPanel Grid.Row="2" Grid.ColumnSpan="2" Orientation="Horizontal" HorizontalAlignment="Left" Margin="0,8,0,0">
                <Button Content="ذخیره" IsDefault="True" Command="{Binding SaveCommand}" ToolTip="ذخیره تغییرات" />
                <Button x:Name="CancelButton" Content="انصراف" IsCancel="True" Click="OnCancel" />
                <Rectangle Width="40" Height="4" Fill="{StaticResource AccentBrush}" RadiusX="2" RadiusY="2" VerticalAlignment="Center" />
            </StackPanel>
        </Grid>
    </DockPanel>
</Window>
`;
