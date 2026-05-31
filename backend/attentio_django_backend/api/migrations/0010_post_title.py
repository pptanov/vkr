from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('api', '0009_user_email_verified'),
    ]

    operations = [
        migrations.AddField(
            model_name='post',
            name='title',
            field=models.CharField(blank=True, max_length=200),
        ),
    ]
