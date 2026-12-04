Source: https://docs.followupboss.com/docs/inbox-apps-attachments

---
updatedAt: 2026-11-10T14:08:49.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# Attachments

> 📘 **Attachment support is optional.**
>
> Attachments are an optional feature and disabled by default. Please let us know at <api@followupboss.com> if you would like attachment support enabled for your Inbox App.

Inbox Apps have the ability to send and receive attachments. Partners can utilize the Inbox App API to include attachments which are visible in the FUB Inbox and lead timeline.

## Supported attachments

Attachment support is currently limited to the following MIME Types. Additional MIME Types may be supported in the future based on customer and partner feedback.

* `image/png`
* `image/jpg`
* `image/jpeg`
* `image/gif`
* `application/pdf`

## Including attachments with a message

To include an attachment with a message you are sending to Follow Up Boss, include the `attachments` object in your [add message request](https://docs.followupboss.com/reference/inbox-apps-add-message) with the filename and fully qualified URL where the attachment can be accessed.

### Durability

Follow Up Boss will download and re-host attachments in perpetuity, requiring only a short TTL (we recommend 20 minutes) for the URL provided by you.

## Receiving attachments from Follow Up Boss

When attachments are enabled for your Inbox App and a user sends an attachment from Follow Up Boss, we will include an `attachments` object in the `inboxAppReply` webhook payload. This payload includes the filename, a signed URL with a 20 minute TTL, and a mime type.

See [Inbox App Webhooks](https://docs.followupboss.com/docs/inbox-apps-webhooks) for more information.
