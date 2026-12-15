# kotlinx.serialization: keep generated serializers for the stored models.
-keepattributes *Annotation*, InnerClasses
-keepclassmembers class io.github.itisnotkeshav.zuri.** {
    *** Companion;
    kotlinx.serialization.KSerializer serializer(...);
}
-keep,includedescriptorclasses class io.github.itisnotkeshav.zuri.**$$serializer { *; }
