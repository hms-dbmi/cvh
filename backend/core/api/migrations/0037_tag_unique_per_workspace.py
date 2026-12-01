"""One tag per key and value in a workspace.

Tags are found again by their text (`get_or_create`), so two rows with the
same workspace, key and tag made every later lookup of that tag fail with
MultipleObjectsReturned. Collapse any existing duplicates before adding the
constraint: move their datasets and visualizations onto the lowest-id row and
delete the rest. Rows without a workspace or a key aren't covered (Postgres
treats NULLs as distinct), so they're left alone.
"""

from django.db import migrations, models


def merge_duplicate_tags(apps, schema_editor):
    Tag = apps.get_model("api", "Tag")
    Dataset = apps.get_model("api", "Dataset")
    VisualizationConf = apps.get_model("api", "VisualizationConf")
    duplicates = (
        Tag.objects.filter(project_key__isnull=False, key__isnull=False)
        .values("project_key", "key", "tag")
        .annotate(rows=models.Count("id"))
        .filter(rows__gt=1)
    )
    for group in duplicates:
        rows = Tag.objects.filter(
            project_key=group["project_key"], key=group["key"], tag=group["tag"]
        ).order_by("id")
        keep = rows.first()
        extra = rows.exclude(pk=keep.pk)
        for model in (Dataset, VisualizationConf):
            for tagged in model.objects.filter(tags__in=extra).distinct():
                tagged.tags.add(keep)
        extra.delete()


class Migration(migrations.Migration):
    # The merge deletes tags that datasets point at, which leaves deferred
    # foreign key checks pending, and Postgres won't alter a table in the same
    # transaction. So the merge commits in its own, before the constraint.
    atomic = False

    dependencies = [
        ("api", "0036_yac_access_request"),
    ]

    operations = [
        migrations.RunPython(
            merge_duplicate_tags, migrations.RunPython.noop, atomic=True
        ),
        migrations.AddConstraint(
            model_name="tag",
            constraint=models.UniqueConstraint(
                fields=("project_key", "key", "tag"), name="unique_tag_per_workspace"
            ),
        ),
    ]
